#!/usr/bin/env python3
"""DexGuitar lesson client. Standard library only. Never send media or credentials as JSON."""
import argparse
import base64
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

ASSETS = Path(__file__).resolve().parents[1]/"assets"
LOCAL = "http://127.0.0.1:8765"
NOTE_FIELDS = {"time","duration","midi","string","fret","finger","slide_to","vibrato","stroke","technique","pluck","motion","rightHand","thumbPick","spread","bend","bend_type"}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def score_bytes(file):
    if not file.is_file() or file.suffix.lower() != ".json" or file.stat().st_size > 65536:
        raise ValueError("Use a JSON score smaller than 64 KiB.")
    return encode_score(json.loads(file.read_text(encoding="utf-8")))


def encode_score(body):
    if type(body) is not dict or set(body)-{"notes","title","bpm","tone","instrument"}:
        raise ValueError("Only a title, bpm, tone, instrument and notes can be submitted.")
    if body.get("instrument","electric") not in ("acoustic","electric"):
        raise ValueError("Unknown guitar type.")
    if not isinstance(body.get("notes"),list) or not body["notes"]:
        raise ValueError("Enter at least one note.")
    if not isinstance(body.get("title",""),str) or len(body.get("title",""))>80:
        raise ValueError("Title must be text up to 80 characters.")
    if body.get("tone","glass") not in ("glass","dry","drive","ambient") or type(body.get("bpm",85)) is not int:
        raise ValueError("Check tone and BPM.")
    for row in body["notes"]:
        if not isinstance(row,dict) or set(row)-NOTE_FIELDS:
            raise ValueError("Unsupported note fields. Do not include media, paths or transcripts.")
        for k,v in row.items():
            if k=="thumbPick" and v is True:continue
            if k in ("pluck","motion","rightHand"):
                if v in {"pluck":("pick","p","i","m","a","c"),"motion":("single","pinch","roll","strum"),
                         "rightHand":("pick","fingerstyle","hybrid")}[k]:continue
                raise ValueError("Invalid right hand action.")
            if k=="technique" and v in ("hammer","pull","pick","mute","slide"):continue
            if k=="stroke" and v in ("down","up"):continue
            if k=="vibrato" and type(v) is bool:continue
            if k=="bend_type" and v in ("bend","release","prebend","prebend_release"):continue
            if k not in ("thumbPick","technique","stroke","vibrato","bend_type") and type(v) in (int,float):continue
            raise ValueError("Invalid note field: "+k)
    return json.dumps(body, ensure_ascii=False, separators=(",",":"), allow_nan=False).encode()


def request(url, data=None):
    url=url.rstrip("/")
    headers={"Accept":"application/json","Content-Type":"application/json"}
    cloud=bool(re.fullmatch(r"https://[a-z0-9][a-z0-9.-]*\.run\.app",url))
    if not cloud and not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}",url):
        raise ValueError("Use a trusted https://…run.app service or http://127.0.0.1:PORT.")
    if cloud:
        gc=shutil.which("gcloud") or str(Path.home()/".local/share/dexguitar/bin/gcloud")
        if not Path(gc).is_file():
            raise ValueError("Set up Google Cloud CLI for the private service.")
        token=subprocess.run([gc,"auth","print-identity-token","--quiet"],stdout=subprocess.PIPE,
                             text=True,timeout=45,check=True).stdout.strip()
        if not token:raise ValueError("Sign in to gcloud with an authorized account.")
        headers["Authorization"]="Bearer "+token
    path="/healthz" if data is None else "/v1/lessons"
    req=urllib.request.Request(url+path,data=data,headers=headers)
    handlers=[NoRedirect()] if cloud else [NoRedirect(),urllib.request.ProxyHandler({})]
    try:
        with urllib.request.build_opener(*handlers).open(req,timeout=310) as res:
            raw=res.read(7_000_001)
    except urllib.error.HTTPError as e:
        if e.code in (401,403):
            raise ValueError("Access denied. Check the signed-in account and Cloud Run Invoker permission.")
        try: detail=json.loads(e.read(1024))["error"]
        except Exception:detail="service unavailable"
        raise ValueError(f"HTTP {e.code} · {detail}")
    if len(raw)>7_000_000: raise ValueError("Result is too large.")
    result=json.loads(raw)
    if result.get("version")!=1: raise ValueError("Incompatible service.")
    return result


def package(result, out, reference=None):
    if out.suffix.lower()!=".html":
        raise ValueError("Choose an output file ending in .html")
    lesson=result["lesson"]
    wav=result["audio_wav"]
    audio=base64.b64decode(wav,validate=True)
    if audio[:4]!=b"RIFF" or audio[8:12]!=b"WAVE" or not lesson["events"]:
        raise ValueError("Missing lesson data or audio")
    # Only inert base64 data crosses the HTML script boundary.
    data=base64.b64encode(json.dumps(lesson,ensure_ascii=False).encode()).decode()
    page=(ASSETS/"player.html").read_text(encoding="utf-8")
    page=page.replace("__DG_DATA__",data).replace("__DG_WAV__",wav)
    page=page.replace("/*__THREE__*/",(ASSETS/"three.js").read_text(encoding="utf-8"))
    clip=""
    if reference is not None:
        if reference.suffix.lower()!=".mp4" or reference.stat().st_size>100*1024**2:
            raise ValueError("Choose a local MP4 no larger than 100 MiB.")
        raw=reference.read_bytes()
        if raw[4:8]!=b"ftyp":raise ValueError("Invalid MP4 container.")
        clip="data:video/mp4;base64,"+base64.b64encode(raw).decode()
    page=page.replace("__DG_REFERENCE__",clip)
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(page,encoding="utf-8")
    c=lesson["checks"]
    print(f"{len(lesson['events'])} notes · {lesson['duration']:.2f} s · {lesson['bpm']} BPM")
    print(f"Contacts matched: {c['fretted']}/{c['targets']} fretted · {c['releases']}/{c['strokes']} plucked")
    print(out.resolve())


def main():
    ap=argparse.ArgumentParser(description="Build an offline DexGuitar lesson.")
    ap.add_argument("action",choices=["demo","build","doctor"])
    ap.add_argument("score",type=Path,nargs="?")
    ap.add_argument("--embed-reference",type=Path,metavar="LOCAL_MP4",
                    help="Include a copy of the MP4 in the output HTML only. Never sent to the API.")
    ap.add_argument("--url",default=os.getenv("DEXGUITAR_URL") or LOCAL,
                    help="Trusted operator-configured endpoint only.")
    ap.add_argument("--out",type=Path,default=Path("lesson.html"))
    args=ap.parse_args()
    if args.action=="doctor":
        if request(args.url).get("ok") is not True:raise ValueError("Service is not ready.")
        print("DexGuitar v1 ready at "+args.url)
        return
    if args.action=="build" and not args.score:ap.error("build requires a score.json file")
    source=args.score if args.action=="build" else ASSETS/"demo.json"
    package(request(args.url,score_bytes(source)),args.out,args.embed_reference)


if __name__=="__main__":
    try: main()
    except (OSError,ValueError,KeyError,TypeError,RecursionError,subprocess.SubprocessError) as err:
        sys.exit(f"DexGuitar · {err}")
