"""Install the local, on-demand simulation engine and its user-scoped Codex Skill."""
import filecmp
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE=Path(__file__).resolve().parent
BASE=Path.home()/'.local/share/dexguitar'
RUNTIME=BASE/'cpu-v1'
PY=RUNTIME/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
TARGET=Path.home()/'.agents/skills/dexguitar'


def run(*args):
    subprocess.run([str(v) for v in args],check=True,stdin=subprocess.DEVNULL)


def matches_install(src):
    if not TARGET.is_dir():
        return False
    def files(root):
        return {p.relative_to(root) for p in root.rglob('*') if p.is_file()
                and '__pycache__' not in p.parts and p.name!='.DS_Store' and p.suffix!='.pyc'}
    members=files(src)
    return members==files(TARGET) and all(filecmp.cmp(src/f,TARGET/f,shallow=False) for f in members)


def install():
    src=HERE/'dexguitar'
    engine=src/'scripts/core'
    if not (engine/'engine/bake.py').is_file():
        sys.exit('Unzip the complete DexGuitar-Setup archive before starting.')
    if sys.version_info<(3,9):sys.exit('Install Python 3.9 or newer first.')
    BASE.mkdir(parents=True,exist_ok=True)
    print('Preparing a local Python 3.12 runtime and MuJoCo. No system packages are modified.',flush=True)
    if not PY.is_file():
        host=shutil.which('python3.12') or (sys.executable if sys.version_info[:2]==(3,12) else None)
        if host:run(host,'-I','-m','venv',RUNTIME)
        else:
            uv=shutil.which('uv')
            if not uv:
                dest=BASE/'uv-bootstrap'
                run(sys.executable,'-I','-m','pip','install','--disable-pip-version-check','--only-binary=:all:',
                    '--target',dest,'--upgrade','uv==0.13.15')
                uv=next(p for p in dest.rglob('uv.exe' if os.name=='nt' else 'uv') if p.is_file())
            run(uv,'venv','--python','3.12','--seed',RUNTIME)
    run(PY,'-I','-m','pip','install','--disable-pip-version-check','--only-binary=:all:',
        '-r',engine/'requirements.txt')
    run(PY,'-I',src/'scripts/studio.py','--doctor')
    TARGET.parent.mkdir(parents=True,exist_ok=True)
    if matches_install(src):
        print('DexGuitar is already up to date.')
    else:
        with tempfile.TemporaryDirectory(dir=TARGET.parent) as tmp:
            staged=Path(tmp)/'skill'
            shutil.copytree(src,staged,ignore=shutil.ignore_patterns('__pycache__','*.pyc','.DS_Store'))
            backup=None
            if TARGET.exists() or TARGET.is_symlink():
                backup=BASE/('previous-skill-'+str(time.time_ns()))
                TARGET.rename(backup)
                print('Previous Skill kept at',backup)
            try:staged.rename(TARGET)
            except Exception:
                if backup:backup.rename(TARGET)
                raise
    print('Installed:',TARGET)
    print('Next step: open DexGuitar Web Studio at https://dexguitar-b75da6e13d.web.app/, register and sign in, and start lesson generation from the web page.')
    print('Do not invoke the DexGuitar Skill directly in Codex without starting from Web Studio.')
    print('安装完成。请前往 DexGuitar 网页端（https://dexguitar-b75da6e13d.web.app/）注册并登录，在网页中上传视频并点击「在 Codex 中继续」发起制作。')
    print('请勿脱离网页端在 Codex 中直接自行调用 DexGuitar 技能。')


if __name__=='__main__':
    try:install()
    except (OSError,subprocess.SubprocessError) as exc:sys.exit('Setup failed. Check Python, pip and connectivity. '+str(exc))
