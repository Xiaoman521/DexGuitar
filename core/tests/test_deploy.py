"""Check boundaries with a fake command runner. No Google login or network needed."""
from argparse import Namespace
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from urllib.error import HTTPError

from ops import cloud


class Deployment(TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.calls=[]
        self.args=Namespace(project="dexguitar-private-test",create=True,
                            project_only=False,billing_account=None,region="us-central1")
        for p in (patch.object(cloud,"STATE",self.root/".state"),
                  patch.object(cloud,"ROOT",self.root/"service"),
                  patch.object(cloud,"gc",side_effect=self.command)):
            p.start()
            self.addCleanup(p.stop)

    def command(self,*cmd,**kwargs):
        self.calls.append(cmd)
        if cmd[:2]==("projects","describe") and cmd[-1]=="--format=value(lifecycleState)":
            return "ACTIVE"
        return {("auth","list"):"operator@example.invalid", ("billing","projects"):"False",
                ("run","services"):"https://test-123.us-central1.run.app"}.get(cmd[:2],"")

    def test_create_project_only(self):
        self.args.project_only=True
        cloud.deploy(self.args,None)
        self.assertEqual(self.calls,[
            ("auth","list","--filter=status:ACTIVE","--format=value(account)","--verbosity=error"),
            ("projects","create",self.args.project,"--name=DexGuitar","--no-enable-cloud-apis"),
            ("projects","describe",self.args.project,"--format=value(lifecycleState)")])
        self.assertEqual((cloud.STATE/"project").read_text().strip(),self.args.project)
        self.calls.clear()
        self.args.create=False
        self.args.project=None
        cloud.deploy(self.args,None)
        self.assertEqual([c[:2] for c in self.calls],[("auth","list"),("projects","describe")])

    def test_no_account(self):
        with patch.object(cloud,"gc",return_value=""),self.assertRaisesRegex(SystemExit,"login"):
            cloud.deploy(self.args,self.root)
        self.assertFalse(cloud.STATE.exists())

    def test_stops_before_billing(self):
        with self.assertRaisesRegex(SystemExit,"billing-account"):
            cloud.deploy(self.args,self.root)
        self.assertEqual((cloud.STATE/"project").read_text().strip(),self.args.project)
        self.assertFalse(any(row[:3]==("billing","projects","link") or row[0]=="run" for row in self.calls))

    def test_private_service(self):
        self.args.billing_account="test-account"
        denied=HTTPError("https://test.invalid",403,"Denied",None,None)
        with patch("urllib.request.urlopen",side_effect=denied):
            cloud.deploy(self.args,self.root)
        cmd=next(row for row in self.calls if row[:2]==("run","deploy"))
        for arg in ("--no-allow-unauthenticated","--invoker-iam-check","--cpu=1","--memory=1Gi",
                    "--min=0","--max=1","--concurrency=1","--cpu-throttling","--source=."):
            self.assertIn(arg,cmd)
        binding=next(row for row in self.calls if row[:2]==("projects","add-iam-policy-binding"))
        self.assertIn("--role=roles/run.builder",binding)
        self.assertFalse(any("runtime" in arg for arg in binding))
