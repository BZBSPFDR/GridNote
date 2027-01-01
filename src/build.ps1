$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot\.."
$env:JAVA_HOME='D:\AI\AndroidVM\jdk'
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
$b="$pwd\android-15"
function Assert-Build {if($LASTEXITCODE){throw "build failed $LASTEXITCODE"}}
New-Item -ItemType Directory -Force pc,pc/web |Out-Null
Copy-Item lib/net462/Microsoft.Web.WebView2.Core.dll,lib/net462/Microsoft.Web.WebView2.WinForms.dll,runtimes/win-x64/native/WebView2Loader.dll,LICENSE.txt,NOTICE.txt pc
Copy-Item src/web/* pc/web
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:src/icon.ico /out:pc/GridNote.exe /r:pc/Microsoft.Web.WebView2.Core.dll /r:pc/Microsoft.Web.WebView2.WinForms.dll src\Desktop.cs
Assert-Build
if(Test-Path "$pwd\sdk") {
 $env:ANDROID_HOME="$pwd\sdk"
 $env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
}
$env:GRADLE_USER_HOME="$pwd\gradlehome"
$env:ANDROID_USER_HOME="$pwd\androiduser"
$gradle=if(Test-Path "$pwd\gradle-8.11.1\bin\gradle.bat"){"$pwd\gradle-8.11.1\bin\gradle.bat"}else{"gradle"}
& $gradle -p src --console=plain assembleRelease
Assert-Build
Copy-Item (Get-Item src/build/outputs/apk/release/*unsigned.apk).FullName aligned.apk -Force
$env:GN_PASS=Get-Content private/password -Raw
java -jar "$b/lib/apksigner.jar" sign --ks private/gridnote.jks --ks-pass env:GN_PASS --out GridNote.apk aligned.apk
Assert-Build
java -jar "$b/lib/apksigner.jar" verify --verbose GridNote.apk
Assert-Build
Remove-Item Env:\GN_PASS

Compress-Archive -Path pc/* -DestinationPath GridNote-Windows.zip -Force
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:src/icon.ico /out:GridNote-Setup.exe /resource:GridNote-Windows.zip,app.zip /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll src\Setup.cs
Assert-Build
