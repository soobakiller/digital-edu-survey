# e숲 노트북 초기화 - 화면 맨 위 안내 띠 (교육용 계정 권한)
# 점심시간(공식 운영 시간 아님) 동안 일정 간격(기본 10분)마다 잠깐(기본 20초) 노란 띠를 화면 맨 위에 띄움.
# 띠를 누르면 바로 사라짐 (다음 간격에 다시 뜸). 다른 창을 밀어내지 않고 위에 겹쳐서 보여 줌.
# -Until 13:30          : 이 시각이 되면 끝
# -CloseAfterSec 30     : (확인용) 몇 초 뒤 끝
# -IntervalSec / -ShowSec : (확인용) 간격·보이는 시간 바꾸기

param([string]$Until = '', [int]$CloseAfterSec = 0, [int]$IntervalSec = 0, [int]$ShowSec = 0)

. "$PSScriptRoot\Common.ps1"

$mutex = New-Object System.Threading.Mutex($false, 'Local\eSoopBanner')
if (-not $mutex.WaitOne(0)) { exit }

$now = Get-Date
if ($CloseAfterSec -gt 0) { $end = $now.AddSeconds($CloseAfterSec) }
elseif ($Until -match '^\d{1,2}:\d{2}$') { $end = ConvertTo-DayTime $Until $now }
else { exit }
if ($end -le $now) { exit }

Initialize-UI
$s = Read-Settings
if ($IntervalSec -le 0) { $IntervalSec = $s.BannerIntervalMinutes * 60 }
if ($ShowSec -le 0) { $ShowSec = $s.BannerShowSeconds }
$notice = Read-Notice
$ab = Get-AbsentInterval $s $now
$map = @{ '점심시작' = ('{0:HH:mm}' -f $now); '점심끝' = ('{0:HH:mm}' -f $end) }
if ($ab) { $map['점심시작'] = ('{0:HH:mm}' -f $ab.Start); $map['점심끝'] = ('{0:HH:mm}' -f $ab.End) }
$text = (Format-Notice $notice['점심시간 띠'] $map) -replace "\r?\n", '  '

if (-not ('ESoop.Banner2' -as [type])) {
    Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Windows.Forms;

namespace ESoop {
    public class Banner2 : Form {
        DateTime endTime, nextShow, hideAt;
        int intervalSec, showSec;
        Timer timer;
        bool showing;

        public Banner2(string text, DateTime end, int height, float fontSize, int interval, int show) {
            endTime = end; intervalSec = Math.Max(10, interval); showSec = Math.Max(3, show);
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(250, 204, 21);   // 경고 노란색
            Label l = new Label();
            l.Dock = DockStyle.Fill;
            l.Text = text + "     (누르면 닫혀요)";
            l.ForeColor = Color.FromArgb(28, 25, 23);
            l.Font = new Font("Malgun Gothic", fontSize, FontStyle.Bold);
            l.TextAlign = ContentAlignment.MiddleCenter;
            l.AutoEllipsis = true;
            l.Cursor = Cursors.Hand;
            l.Click += delegate { HideBanner(); };
            Controls.Add(l);
            Panel line = new Panel();
            line.Dock = DockStyle.Bottom;
            line.Height = Math.Max(2, height / 16);
            line.BackColor = Color.FromArgb(202, 138, 4);
            Controls.Add(line);
            Rectangle b = Screen.PrimaryScreen.Bounds;
            Bounds = new Rectangle(b.Left, b.Top, b.Width, height);
            showing = true;
            hideAt = DateTime.Now.AddSeconds(showSec);
            nextShow = DateTime.Now.AddSeconds(intervalSec);
            timer = new Timer();
            timer.Interval = 1000;
            timer.Tick += delegate { Tick(); };
            timer.Start();
        }

        void Tick() {
            DateTime now = DateTime.Now;
            if (now >= endTime) { timer.Stop(); Close(); return; }
            if (showing && now >= hideAt) HideBanner();
            if (!showing && now >= nextShow) {
                showing = true;
                hideAt = now.AddSeconds(showSec);
                nextShow = now.AddSeconds(intervalSec);
                Opacity = 1;
                Show();
                TopMost = false; TopMost = true;
            }
        }

        void HideBanner() {
            showing = false;
            Hide();
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams {
            get {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= 0x08000000 | 0x00000080; // 눌러도 쓰던 창을 뺏지 않음, 작업 표시줄에 안 보임
                return cp;
            }
        }
    }
}
'@
}

$g = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero); $dpi = $g.DpiX / 96.0; $g.Dispose()
$form = New-Object ESoop.Banner2($text, $end, [int](48 * $dpi), [single]15, $IntervalSec, $ShowSec)
Write-Log ("안내 띠 시작 (~{0:HH:mm}, {1}초마다 {2}초)" -f $end, $IntervalSec, $ShowSec)
[System.Windows.Forms.Application]::Run($form)
