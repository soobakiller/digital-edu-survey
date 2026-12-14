# e숲 노트북 초기화 - 제거 (제거하기.bat 이 실행. 관리자 권한 필요)

$ErrorActionPreference = 'Continue'
. "$PSScriptRoot\Common.ps1"

if (-not (Test-Admin)) {
    try {
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $PSCommandPath)
    } catch {
        Write-Host '관리자 권한이 필요해요.'
        Read-Host '엔터를 누르면 닫혀요'
    }
    exit
}

Write-Host '=============================================='
Write-Host '   e숲 노트북 초기화 제거'
Write-Host '=============================================='
Write-Host '자동 정리·자동 종료·안내 창을 모두 끄고 원래대로 되돌려요.'
Write-Host ''
$ans = Read-Host '제거할까요? (Y 를 누르고 엔터)'
if ($ans.Trim().ToUpper() -ne 'Y') { Write-Host '취소했어요.'; Read-Host '엔터를 누르면 닫혀요'; exit }
$delUser = Read-Host "교육용 계정($EduUser)도 지울까요? (Y = 지움 / 그냥 엔터 = 남겨 둠)"

Write-Host '▶ 예약 작업 지우기'
Get-ScheduledTask -TaskPath '\eSoop\' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
& schtasks.exe /Delete /TN '\eSoop' /F 2>$null | Out-Null

Write-Host "▶ 시작 메뉴 'e숲 관리' 지우기"
Remove-Item -LiteralPath (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\e숲 관리') -Recurse -Force -ErrorAction SilentlyContinue

Write-Host '▶ 윈도우 설정 되돌리기'
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name 'HideFastUserSwitching' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name 'EnableFirstLogonAnimation' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OOBE' -Name 'DisablePrivacyExperience' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Google\Chrome' -Name 'DefaultBrowserSettingEnabled' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' -Name 'HideFirstRunExperience' -ErrorAction SilentlyContinue
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' -Name 'DefaultBrowserSettingEnabled' -ErrorAction SilentlyContinue

$u = Get-LocalUser -Name $EduUser -ErrorAction SilentlyContinue
if ($u) {
    if ($delUser.Trim().ToUpper() -eq 'Y') {
        Write-Host '▶ 교육용 계정 지우기'
        $ids = @(Get-Process -IncludeUserName -ErrorAction SilentlyContinue |
            Where-Object { $_.UserName -and $_.UserName.Split('\')[-1] -eq $EduUser -and $_.SessionId -gt 0 } |
            Select-Object -ExpandProperty SessionId -Unique)
        foreach ($id in $ids) { & "$env:WINDIR\System32\logoff.exe" $id }
        Start-Sleep -Seconds 5
        $sid = $u.SID.Value
        Get-CimInstance -ClassName Win32_UserProfile | Where-Object { $_.SID -eq $sid } | Remove-CimInstance -ErrorAction SilentlyContinue
        Remove-LocalUser -Name $EduUser
    } else {
        Enable-LocalUser -Name $EduUser -ErrorAction SilentlyContinue
        Write-Host '  교육용 계정은 남겨 뒀어요. (이제 자동으로 지워지지 않아요)'
    }
}

Write-Host "▶ 프로그램 폴더 지우기 ($ESoopDir)"
Set-Location $env:WINDIR
Remove-Item -LiteralPath $ESoopDir -Recurse -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '제거가 끝났어요. 노트북을 다시 시작하세요.' -ForegroundColor Green
Read-Host '엔터를 누르면 닫혀요'
