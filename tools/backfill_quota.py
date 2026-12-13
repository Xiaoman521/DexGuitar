"""Account for existing lessons without downloading songs or recordings. Uses gcloud or a local emulator."""
import argparse
import collections
import json
import os
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request


def run(project, apply):
    emulator = os.environ.get("FIRESTORE_EMULATOR_HOST")
    origin = "http://" + emulator if emulator else "https://firestore.googleapis.com"
    token = "owner" if emulator else subprocess.check_output(
        ["gcloud", "auth", "print-access-token"], text=True).strip()
    root = f"{origin}/v1/projects/{project}/databases/(default)/documents"

    def request(url, data=None, method=None):
        body = json.dumps(data).encode() if data is not None else None
        req = urllib.request.Request(url, data=body, method=method, headers={
            "Authorization": "Bearer " + token, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=90) as reply:
            return json.load(reply)

    def scan(collection, fields, descendants=False):
        query = {"from": [{"collectionId": collection, "allDescendants": descendants}],
                 "select": {"fields": [{"fieldPath": f} for f in fields]},
                 "orderBy": [{"field": {"fieldPath": "__name__"}, "direction": "ASCENDING"}],
                 "limit": 250}
        while True:
            page = [r["document"] for r in request(root + ":runQuery", {"structuredQuery": query})
                    if "document" in r]
            yield from page
            if len(page) < query["limit"]:
                return
            query["startAt"] = {"values": [{"referenceValue": page[-1]["name"]}], "before": False}

    accounts = collections.defaultdict(lambda: {"wide": set(), "post": set()})
    for row in scan("lessons", ["__name__"], True):
        parts = row["name"].split("/documents/", 1)[1].split("/")
        if len(parts) == 4 and parts[0] == "users" and parts[2] == "lessons":
            accounts[parts[1]]["wide"].add(parts[3])
    for row in scan("owners", ["uid", "state"]):
        fields = row.get("fields", {})
        uid = fields.get("uid", {}).get("stringValue")
        if uid and fields.get("state", {}).get("stringValue") != "rejected":
            accounts[uid]["post"].add(row["name"].rsplit("/", 1)[1])

    added = 0
    for uid, inventory in accounts.items():
        url = root + "/users/" + urllib.parse.quote(uid, safe="") + "/limits/usage"
        for attempt in range(5):
            try:
                old = request(url)
            except urllib.error.HTTPError as err:
                if err.code != 404:
                    raise
                old = {}
            fields = old.get("fields", {})
            pools = {key: {x["stringValue"] for x in fields.get(key, {}).get(
                "arrayValue", {}).get("values", [])} for key in ("small", "large", "wide", "post")}
            new_lessons = inventory["wide"] - pools["small"] - pools["large"] - pools["wide"]
            new_posts = inventory["post"] - pools["post"]
            count = len(new_lessons) + len(new_posts)
            if not count or not apply:
                added += count
                break
            pools["wide"].update(new_lessons)
            pools["post"].update(new_posts)
            if not old:
                fields.update(saves={"integerValue": "0"}, posts={"integerValue": "0"},
                              time={"timestampValue": "1970-01-01T00:00:00Z"},
                              root={"stringValue": ""}, kind={"stringValue": "wide"},
                              action={"stringValue": "backfill"})
            for key, values in pools.items():
                fields[key] = {"arrayValue": {"values": [{"stringValue": v} for v in sorted(values)]}}
            precondition = ({"currentDocument.updateTime": old["updateTime"]} if old
                            else {"currentDocument.exists": "false"})
            try:
                request(url + "?" + urllib.parse.urlencode(precondition), {"fields": fields}, "PATCH")
                added += count
                break
            except urllib.error.HTTPError as err:
                if err.code not in (400, 409, 412) or attempt == 4:
                    raise
                time.sleep(0.1 * 2**attempt)
    print(f"{len(accounts)} accounts, {added} reservations {'added' if apply else 'to add'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    run(args.project, args.apply)
