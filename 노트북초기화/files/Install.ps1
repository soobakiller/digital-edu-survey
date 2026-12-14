# e숲 노트북 초기화 - 설치 (설치하기.bat 이 실행. 관리자 권한 필요)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Common.ps1"

if (-not (Test-Admin)) {
    try {
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $PSCommandPath)
    } catch {
        Write-Host '관리자 권한이 필요해요. 관리자 비밀번호를 넣어야 설치할 수 있어요.'
        Read-Host '엔터를 누르면 닫혀요'
    }
    exit
}

function Step([string]$t) { Write-Host ''; Write-Host "▶ $t" -ForegroundColor Cyan }

Write-Host '=============================================='
Write-Host '   e숲 노트북 초기화 설치'
Write-Host '=============================================='
Write-Host ''
Write-Host '이 노트북에 다음을 설정해요:'
Write-Host "  - '교육용' 계정 (비밀번호 없음, 일반 계정)"
Write-Host '  - 교육용 계정을 쓰고 나면 기록을 자동으로 지우는 예약 작업'
Write-Host '  - 운영 시간 끝·오래 안 씀 자동 종료, 안내 창'
Write-Host "  - 프로그램 위치: $ESoopDir"
Write-Host ''
Write-Host '※ 지금 로그인한 계정은 비밀번호가 있는 관리자 계정이어야 해요.' -ForegroundColor Yellow
Write-Host '※ 크롬·카카오톡 등은 이 관리자 계정으로 미리 설치해 두세요.' -ForegroundColor Yellow
Write-Host ''
$ans = Read-Host '설치할까요? (Y 를 누르고 엔터)'
if ($ans.Trim().ToUpper() -ne 'Y') { Write-Host '설치를 취소했어요.'; Read-Host '엔터를 누르면 닫혀요'; exit }

if ($env:USERNAME -eq $EduUser) {
    Write-Host '교육용 계정에서는 설치할 수 없어요. 관리자 계정으로 로그인해서 다시 실행하세요.' -ForegroundColor Red
    Read-Host '엔터를 누르면 닫혀요'; exit
}

try {
    # 1) 파일 복사
    Step '프로그램 파일 복사'
    foreach ($d in @($ESoopDir, $DataDir, $ShortcutDir)) {
        if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    }
    foreach ($f in @('Common.ps1', 'Logon.ps1', 'Cleanup.ps1', 'EndSession.ps1', 'Extend.ps1', 'Banner.ps1', 'Uninstall.ps1', 'run.vbs')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $ESoopDir -Force
    }
    foreach ($f in @('설정.txt', '안내문.txt')) {
        $dst = Join-Path $ESoopDir $f
        if (Test-Path -LiteralPath $dst) { Write-Host "  $f 은(는) 이미 있어서 그대로 둬요 (고친 내용 유지)." }
        else { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $dst }
    }

    # 2) 폴더 권한: 관리자·SYSTEM만 고칠 수 있고, 다른 사람은 읽기만
    Step '폴더 권한 설정'
    & icacls.exe $ESoopDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' /T /C /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { throw '폴더 권한 설정에 실패했어요.' }

    # 3) 교육용 계정
    Step "교육용 계정 ($EduUser / 화면 이름: $EduFullName)"
    $u = Get-LocalUser -Name $EduUser -ErrorAction SilentlyContinue
    if (-not $u) {
        New-LocalUser -Name $EduUser -FullName $EduFullName -Description 'e숲 교육용 (사용 후 자동 초기화)' -NoPassword -AccountNeverExpires -UserMayNotChangePassword | Out-Null
        Write-Host '  새로 만들었어요.'
    } else {
        Set-LocalUser -Name $EduUser -FullName $EduFullName
        Enable-LocalUser -Name $EduUser
        Write-Host '  이미 있어서 그대로 써요.'
    }
    Set-LocalUser -Name $EduUser -PasswordNeverExpires $true
    try { Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $EduUser -ErrorAction Stop } catch { }
    try { Remove-LocalGroupMember -SID 'S-1-5-32-544' -Member $EduUser -ErrorAction Stop; Write-Host '  관리자 그룹에서 뺐어요.' } catch { }

    # 4) 윈도우 설정
    Step '윈도우 설정 (자동 로그인 끔, 사용자 전환 숨김, 첫 로그인 안내 줄이기, 브라우저 첫 화면)'
    function Set-Reg([string]$path, [string]$name, $value, [string]$type = 'DWord') {
        if (-not (Test-Path $path)) { New-Item -Path $path -Force | Out-Null }
        New-ItemProperty -Path $path -Name $name -Value $value -PropertyType $type -Force | Out-Null
    }
    Set-Reg 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' 'AutoAdminLogon' '0' 'String'
    Set-Reg 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' 'HideFastUserSwitching' 1
    Set-Reg 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' 'EnableFirstLogonAnimation' 0
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OOBE' 'DisablePrivacyExperience' 1
    Set-Reg 'HKLM:\SOFTWARE\Policies\Google\Chrome' 'DefaultBrowserSettingEnabled' 0
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'HideFirstRunExperience' 1
    Set-Reg 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' 'DefaultBrowserSettingEnabled' 0

    # 5) 예약 작업
    Step '예약 작업 등록'
    $tp = '\eSoop\'
    Get-ScheduledTask -TaskPath $tp -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
    $ps = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances Parallel -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
    $sysPrincipal = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
    function New-CleanupAction([string]$mode) {
        New-ScheduledTaskAction -Execute $ps -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}\Cleanup.ps1" -Mode {1}' -f $ESoopDir, $mode)
    }

    # 교육용 로그인 때: 안내 창·자동 종료 감시 (교육용 권한)
    $userSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskPath $tp -TaskName '교육용 로그인' -Settings $userSettings `
        -Action (New-ScheduledTaskAction -Execute "$env:WINDIR\System32\wscript.exe" -Argument ('"{0}\run.vbs" Logon.ps1' -f $ESoopDir)) `
        -Trigger (New-ScheduledTaskTrigger -AtLogOn -User "$env:COMPUTERNAME\$EduUser") `
        -Principal (New-ScheduledTaskPrincipal -UserId "$env:COMPUTERNAME\$EduUser" -LogonType Interactive -RunLevel Limited) | Out-Null

    # 켤 때 정리
    Register-ScheduledTask -TaskPath $tp -TaskName '정리 - 켤 때' -Settings $settings -Principal $sysPrincipal `
        -Action (New-CleanupAction 'Startup') -Trigger (New-ScheduledTaskTrigger -AtStartup) | Out-Null

    # 로그아웃할 때 정리 (System 로그 Winlogon 7002 = 로그아웃)
    $cls = Get-CimClass -ClassName MSFT_TaskEventTrigger -Namespace 'Root/Microsoft/Windows/TaskScheduler'
    $logoffTrigger = New-CimInstance -CimClass $cls -ClientOnly
    $logoffTrigger.Enabled = $true
    $logoffTrigger.Subscription = '<QueryList><Query Id="0" Path="System"><Select Path="System">*[System[Provider[@Name=''Microsoft-Windows-Winlogon''] and EventID=7002]]</Select></Query></QueryList>'
    Register-ScheduledTask -TaskPath $tp -TaskName '정리 - 로그아웃할 때' -Settings $settings -Principal $sysPrincipal `
        -Action (New-CleanupAction 'Logoff') -Trigger $logoffTrigger | Out-Null

    # 누군가 로그인할 때 (관리자가 들어오면 남은 교육용 정리)
    Register-ScheduledTask -TaskPath $tp -TaskName '정리 - 로그인할 때' -Settings $settings -Principal $sysPrincipal `
        -Action (New-CleanupAction 'Logon') -Trigger (New-ScheduledTaskTrigger -AtLogOn) | Out-Null

    # 5분마다 예비 확인
    $rep = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
    Register-ScheduledTask -TaskPath $tp -TaskName '정리 - 5분마다 확인' -Settings $settings -Principal $sysPrincipal `
        -Action (New-CleanupAction 'Periodic') -Trigger $rep | Out-Null

    # 6) 시작 메뉴 'e숲 관리' (선생님용. 누르면 관리자 비밀번호를 물어봄)
    Step "시작 메뉴에 'e숲 관리' 추가"
    $menu = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\e숲 관리'
    if (-not (Test-Path -LiteralPath $menu)) { New-Item -ItemType Directory -Path $menu -Force | Out-Null }
    $wsh = New-Object -ComObject WScript.Shell
    function New-Lnk([string]$name, [string]$target, [string]$arguments, [string]$icon) {
        $l = $wsh.CreateShortcut((Join-Path $menu "$name.lnk"))
        $l.TargetPath = $target; $l.Arguments = $arguments; $l.IconLocation = $icon; $l.Save()
    }
    $openAdmin = '-NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath {0} -ArgumentList ''{1}'' -Verb RunAs"'
    New-Lnk '연장 사용 허용' "$env:WINDIR\System32\wscript.exe" ('"{0}\run.vbs" Extend.ps1' -f $ESoopDir) "$env:WINDIR\System32\shell32.dll,265"
    New-Lnk '설정 고치기'   $ps ($openAdmin -f 'notepad.exe', "$ESoopDir\설정.txt")   "$env:WINDIR\System32\shell32.dll,70"
    New-Lnk '안내문 고치기' $ps ($openAdmin -f 'notepad.exe', "$ESoopDir\안내문.txt") "$env:WINDIR\System32\shell32.dll,70"
    New-Lnk '바로가기 폴더 열기' "$env:WINDIR\explorer.exe" "`"$ShortcutDir`"" "$env:WINDIR\System32\shell32.dll,4"
    New-Lnk '기록 보기'     $ps ($openAdmin -f 'notepad.exe', "$DataDir\log.txt")    "$env:WINDIR\System32\shell32.dll,1"

    Write-Log '설치 완료'
    Write-Host ''
    Write-Host '=============================================='
    Write-Host '  설치가 끝났어요!' -ForegroundColor Green
    Write-Host '=============================================='
    Write-Host '다음 순서로 확인해 주세요:'
    Write-Host '  1. 노트북을 다시 시작하세요.'
    Write-Host "  2. 로그인 화면에서 '$EduFullName'을 눌러 들어가 보세요 (처음엔 1분쯤 걸려요)."
    Write-Host '  3. 안내 창과 바탕화면 [사용 끝내기]가 보이는지 확인하세요.'
    Write-Host '  4. 바탕화면에 아무 파일이나 만들고 [사용 끝내기] → 다시 로그인했을 때 없어졌는지 확인하세요.'
    Write-Host ''
    Write-Host "선생님용 메뉴: 시작 → 모든 앱 → 'e숲 관리'"
    Write-Host "운영 시간 등은 'e숲 관리 → 설정 고치기'에서 바꿔요."
} catch {
    Write-Host ''
    Write-Host "설치 중 문제가 생겼어요: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host '이 화면을 사진으로 찍어 두세요.'
}
Write-Host ''
Read-Host '엔터를 누르면 닫혀요'
