# e숲 노트북 초기화 - 바탕화면 [사용 끝내기] (교육용 계정 권한)
# 지워질 파일을 보여 주고, 확인하면 로그아웃 → 정리 작업이 기록을 지움

. "$PSScriptRoot\Common.ps1"

$mutex = New-Object System.Threading.Mutex($false, 'Local\eSoopEndSession')
if (-not $mutex.WaitOne(0)) { exit }

Initialize-UI
$notice = Read-Notice
$msg = Format-Notice $notice['사용 끝내기 확인'] @{ '파일목록' = (Get-UserFilesText) }
$r = Show-BigDialog -Title '사용 끝내기' -Message $msg -Buttons @('아니요, 더 쓸게요', '네, 끝낼게요')
if ($r -eq '네, 끝낼게요') {
    Write-Log '로그아웃: 사용 끝내기'
    & shutdown.exe /l /f
}
