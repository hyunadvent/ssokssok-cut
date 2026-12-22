# 플레이 콘솔에 올릴 서명된 AAB와 설치용 APK를 만든다.
# 키 비밀번호는 이 창에서 직접 입력한다(화면·파일·로그에 남지 않는다). 끝나면 환경변수를 지운다.
# 실행: 저장소 루트에서  & .\android\release.ps1
param(
  [string]$Keystore = "$env:USERPROFILE\keys\ssokssok\upload-keystore.jks",
  # 키 별칭은 묻지 않는다(화면에 보이는 입력란에 비밀번호를 잘못 넣지 않게). 다르면 -Alias로 넘긴다
  [string]$Alias = "upload"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path $Keystore)) { throw "업로드 키 파일이 없습니다: $Keystore" }

function Read-Secret([string]$label) {
  $s = Read-Host -AsSecureString $label
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

$alias = $Alias
Write-Host "키 별칭: $alias"
# PKCS12 키 저장소(keytool 기본값)는 키 비밀번호가 저장소 비밀번호와 같아서 한 번만 묻는다
$store = Read-Secret "키 저장소 비밀번호(영문 입력 상태에서)"
$key = $store

try {
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
  $env:SSOKSSOK_UPLOAD_KEYSTORE = $Keystore
  $env:SSOKSSOK_UPLOAD_KEY_ALIAS = $alias
  $env:SSOKSSOK_UPLOAD_STORE_PASSWORD = $store
  $env:SSOKSSOK_UPLOAD_KEY_PASSWORD = $key
  Push-Location $root
  npm run build:play
  if ($LASTEXITCODE -ne 0) { throw "웹 번들 빌드 실패" }
  Push-Location android
  .\gradlew.bat bundleRelease assembleRelease --console=plain
  if ($LASTEXITCODE -ne 0) { throw "Gradle 빌드 실패" }
  Pop-Location
  Pop-Location
  Write-Host ""
  Write-Host "완료:"
  Write-Host "  AAB(플레이 콘솔 업로드): $root\android\app\build\outputs\bundle\release\app-release.aab"
  Write-Host "  APK(휴대폰에 직접 설치): $root\android\app\build\outputs\apk\release\app-release.apk"
} finally {
  Remove-Item Env:SSOKSSOK_UPLOAD_STORE_PASSWORD, Env:SSOKSSOK_UPLOAD_KEY_PASSWORD, Env:SSOKSSOK_UPLOAD_KEY_ALIAS, Env:SSOKSSOK_UPLOAD_KEYSTORE -ErrorAction SilentlyContinue
  $store = $null; $key = $null
}
