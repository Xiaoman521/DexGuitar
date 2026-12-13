#!/usr/bin/env python3
"""Provision an IAM-only Cloud Run CPU service, from a minimal private source bundle."""
import argparse
from pathlib import Path
import os
import re
import secrets
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".state"
SERVICE = "dexguitar-cpu"
BUNDLE = [
    "Dockerfile", ".dockerignore", "requirements.txt", "planner.py", "lesson.py", "service.py",
    "engine/bake.py", "engine/right_hand.py", "engine/replay_data.py", "engine/fit.py", "engine/model.py", "engine/render.cjs",
    "engine/strings.js", "engine/shadow_hand/LICENSE", "engine/shadow_hand/left_hand.xml",
    "engine/shadow_hand/right_hand.xml"
]
GC = shutil.which("gcloud") or str(Path.home()/".local/share/dexguitar/bin/gcloud")


def stage(dest):
    meshes = sorted(ROOT.glob("engine/shadow_hand/assets/*.obj"))
    assert meshes, "Missing model files"
    for name in BUNDLE + [p.relative_to(ROOT) for p in meshes]:
        file = ROOT / name
        if file.resolve() != file or not file.is_file():
            sys.exit(f"Invalid runtime asset {name}")
        out = dest / name
        out.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(file,out)
        out.chmod(0o644)
    (dest / ".gcloudignore").write_text(".gcloudignore\n.git\n__pycache__\n")
    print(f"Staged {len(BUNDLE)+len(meshes)} runtime files in {dest}",flush=True)


def gc(*cmd, capture=True, required=True, cwd=None):
    try:
        r = subprocess.run([GC, *cmd, "--quiet"], text=True, cwd=cwd, check=required,
                           stdout=subprocess.PIPE if capture else None)
    except FileNotFoundError:
        sys.exit("Install Google Cloud CLI and run gcloud auth login first.")
    except subprocess.CalledProcessError:
        sys.exit(f"Google Cloud command failed: gcloud {cmd[0]} {cmd[1]}")
    return (r.stdout or "").strip()


def deploy(args, src):
    if not gc("auth","list","--filter=status:ACTIVE","--format=value(account)","--verbosity=error"):
        sys.exit("Google Cloud login required. No cloud changes made.")
    STATE.mkdir(exist_ok=True,mode=0o700)
    saved = STATE / "project"
    if args.create:
        if saved.exists():
            sys.exit("Local project already recorded. Use deploy without --create.")
        project = args.project or ("dexguitar-" + secrets.token_hex(5))
    else:
        project = args.project or (saved.read_text().strip() if saved.exists() else "")
    if not re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project):
        sys.exit("Specify --create for a new project, or supply an existing --project.")
    if args.create:
        extra = ["--no-enable-cloud-apis"] if args.project_only else []
        gc("projects","create",project,"--name=DexGuitar",*extra,capture=False)
        saved.write_text(project+"\n")
    if args.project_only:
        state=gc("projects","describe",project,"--format=value(lifecycleState)")
        if state != "ACTIVE":
            sys.exit(f"Project {project} is recorded. Check its lifecycle state before continuing.")
        print("Active project:",project,flush=True)
        print("No billing association or deployment requested.",flush=True)
        return
    gc("projects","describe",project,"--format=value(projectNumber)")
    print("Target:",project,args.region,flush=True)
    enabled=gc("billing","projects","describe",project,"--format=value(billingEnabled)")
    if enabled.lower()!="true":
        if not args.billing_account:
            sys.exit("Project created or selected. Use --billing-account with an approved billing account to deploy.")
        gc("billing","projects","link",project,"--billing-account="+args.billing_account,capture=False)
    scope = "--project="+project
    gc("services","enable","run.googleapis.com","cloudbuild.googleapis.com","artifactregistry.googleapis.com",
       "iam.googleapis.com","storage.googleapis.com","logging.googleapis.com",scope,capture=False)
    def account(name):
        email=name+"@"+project+".iam.gserviceaccount.com"
        accounts=gc("iam","service-accounts","list",scope,"--format=value(email)").splitlines()
        if email not in accounts:
            gc("iam","service-accounts","create",name,scope,capture=False)
        return email
    runtime=account("dexguitar-runtime")
    builder=account("dexguitar-builder")
    gc("projects","add-iam-policy-binding",project,"--member=serviceAccount:"+builder,
       "--role=roles/run.builder","--condition=None","--format=none",capture=False)
    region="--region="+args.region
    repo="cloud-run-source-deploy"
    repos=gc("artifacts","repositories","list",scope,"--location="+args.region,"--format=value(name)")
    if repo not in {x.split("/")[-1] for x in repos.splitlines()}:
        gc("artifacts","repositories","create",repo,scope,"--location="+args.region,
           "--repository-format=docker",capture=False)
    args_deploy=["run","deploy",SERVICE,scope,region,"--source=.","--cpu=1","--memory=1Gi",
                 "--concurrency=1","--min=0","--max=1","--no-cpu-boost","--cpu-throttling",
                 "--timeout=300","--port=8080","--no-allow-unauthenticated","--invoker-iam-check",
                 "--service-account="+runtime,"--build-service-account=projects/"+project+"/serviceAccounts/"+builder]
    gc(*args_deploy,cwd=src,capture=False)
    url=gc("run","services","describe",SERVICE,region,scope,"--format=value(status.url)")
    if not re.fullmatch(r"https://[a-z0-9.-]+\.run\.app",url):
        sys.exit("Unexpected Cloud Run URL. Verify service in the Cloud console.")
    try:
        with urllib.request.urlopen(url+"/healthz", timeout=25):
            sys.exit("CRITICAL: anonymous health check succeeded. Check invoker IAM immediately.")
    except urllib.error.HTTPError as err:
        if err.code not in (401,403): raise
    (STATE/"url").write_text(url+"\n")
    print("Private endpoint:",url)
    client=ROOT.parent/"skills/dexguitar/scripts/dexguitar.py"
    if client.is_file():
        subprocess.run([sys.executable,client,"demo","--url",url,"--out",STATE/"cloud-test.html"],check=True)


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--stage-only",type=Path,metavar="NEW_DIRECTORY")
    ap.add_argument("--project-only",action="store_true",help="Stop before billing, API activation and deployment")
    ap.add_argument("--create",action="store_true",help="Provision an independent project once")
    ap.add_argument("--project",help="Explicit Google project ID")
    ap.add_argument("--region",default="us-central1")
    ap.add_argument("--billing-account",help="Existing approved account, used only if billing is disabled")
    a=ap.parse_args()
    if a.project_only and (a.billing_account or a.stage_only):
        ap.error("--project-only cannot be combined with --billing-account or --stage-only")
    if a.stage_only:
        a.stage_only.mkdir(parents=True,exist_ok=False)
        stage(a.stage_only)
    elif a.project_only:
        deploy(a,None)
    else:
        with TemporaryDirectory(prefix="dg-build-") as temp:
            stage(Path(temp))
            deploy(a, Path(temp))
