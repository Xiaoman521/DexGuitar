"""Small stateless CPU worker. Cloud Run IAM authenticates requests before WSGI."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from planner import Invalid, plan
from lesson import lesson_data, portable_lesson

ROOT = Path(__file__).resolve().parent
LIMIT = 65536


def simulate(score, *, contacts_only=False):
    deadline = time.monotonic() + 230
    with tempfile.TemporaryDirectory(prefix="dg-") as work:
        directory = Path(work)
        env = dict(PATH=os.environ["PATH"], HOME=work, DG_WORK=work, TMPDIR=work,
                   OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1",
                   VECLIB_MAXIMUM_THREADS="1", PYTHONDONTWRITEBYTECODE="1")
        if contacts_only:env["DG_REPLAY"]="1"
        (directory / "score.json").write_text(json.dumps(score), encoding="utf8")
        commands = [[sys.executable, ROOT/"engine/bake.py"]]
        if not contacts_only:
            commands.append(["node", ROOT/"engine/render.cjs"])
        for cmd in commands:
            subprocess.run(cmd, cwd=directory, env=env, stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                           timeout=max(.1, deadline-time.monotonic()), check=True)
        impact = json.loads((directory/"impact.json").read_bytes())
        if contacts_only:
            return impact
        summary = impact["summary"]
        audio = (directory/"audio.wav").read_bytes()
        return {k: int(summary[k]) for k in ("targets","fretted","strokes","releases")}, audio


def render(request):
    score = plan(request)
    checks, audio = simulate(score)
    lesson = lesson_data(score,checks)
    return {"version":1, "lesson":lesson, "audio_wav":base64.b64encode(audio).decode("ascii")}


def render_studio(body, duration=None):
    score = plan(body)
    if duration is not None:
        score["sourceClip"]["durationSeconds"]=round(max(min(duration,30.),max(e['end'] for e in score['events'])),3)
    impact=simulate(score,contacts_only=True)
    result=portable_lesson(body,score,impact)
    if 'replay' in impact:
        from inspection import diagnostic
        result['replay']=impact['replay']
        result['review']=diagnostic(impact)
    return result


def app(environ, start_response):
    def reply(status, data):
        payload = json.dumps(data, separators=(",",":"), allow_nan=False).encode()
        start_response(status, [("Content-Type","application/json"), ("Cache-Control","no-store"),
                                ("Content-Length",str(len(payload))), ("X-Content-Type-Options","nosniff")])
        return [payload]
    path, method = environ["PATH_INFO"], environ["REQUEST_METHOD"]
    if environ.get("HTTP_ORIGIN") or environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
        return reply("403 Forbidden", {"error":"Use the DexGuitar command-line client"})
    if path == "/healthz" and method == "GET":
        return reply("200 OK", {"service":"dexguitar","version":1,"ok":True})
    if path != "/v1/lessons":
        return reply("404 Not Found", {"error":"No such route"})
    if method != "POST":
        return reply("405 Method Not Allowed", {"error":"Use POST"})
    if environ.get("CONTENT_TYPE","").split(";")[0].strip().lower() != "application/json":
        return reply("415 Unsupported Media Type", {"error":"Expected application/json"})
    try:
        size = int(environ.get("CONTENT_LENGTH") or 0)
    except ValueError:
        size = 0
    if not 0 < size <= LIMIT:
        return reply("413 Payload Too Large", {"error":"Send 1–65536 bytes with Content-Length"})
    try:
        body = json.loads(environ["wsgi.input"].read(size).decode("utf-8"))
    except (ValueError, UnicodeError, RecursionError):
        return reply("400 Bad Request", {"error":"Invalid UTF-8 JSON"})
    try:
        return reply("200 OK",render(body))
    except Invalid as exc:
        return reply("422 Unprocessable Entity",{"error":str(exc)})
    except subprocess.TimeoutExpired:
        return reply("504 Gateway Timeout",{"error":"Split the phrase and retry"})
    except Exception as exc:
        # No score, subprocess output, filesystem or user-supplied text in service logs.
        print("render failure",type(exc).__name__,file=sys.stderr,flush=True)
        return reply("500 Internal Server Error",{"error":"Rendering failed"})
