#ifndef MyAppVersion
  #define MyAppVersion "1.0.5"
#endif

[Setup]
AppId={{8E9E47A1-2C64-4B6E-A3D1-7C9D3A21E0B4}
AppName=DexGuitar
AppVersion={#MyAppVersion}
AppVerName=DexGuitar {#MyAppVersion}
AppPublisher=DexGuitar
AppPublisherURL=https://dexguitar-b75da6e13d.web.app/
AppSupportURL=https://github.com/Xiaoman521/DexGuitar
AppUpdatesURL=https://github.com/Xiaoman521/DexGuitar/releases/latest
DefaultDirName={autopf}\DexGuitar
DefaultGroupName=DexGuitar
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutDir}
OutputBaseFilename=DexGuitar-Windows-x64-Setup
SetupIconFile=DexGuitar.ico
UninstallDisplayIcon={app}\DexGuitar.exe
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
CloseApplications=force
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\DexGuitar"; Filename: "{app}\DexGuitar.exe"
Name: "{group}\{cm:UninstallProgram,DexGuitar}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\DexGuitar"; Filename: "{app}\DexGuitar.exe"; Tasks: desktopicon

[Registry]
; Register per-user dexguitar-auth:// callback scheme for system-browser Google/GitHub sign-in
Root: HKCU; Subkey: "Software\Classes\dexguitar-auth"; ValueType: string; ValueName: ""; ValueData: "URL:DexGuitar Authentication"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\dexguitar-auth"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\dexguitar-auth\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\DexGuitar.exe"",0"
Root: HKCU; Subkey: "Software\Classes\dexguitar-auth\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\DexGuitar.exe"" ""%1"""

[Run]
Filename: "{app}\DexGuitar.exe"; Description: "{cm:LaunchProgram,DexGuitar}"; Flags: nowait postinstall skipifsilent
