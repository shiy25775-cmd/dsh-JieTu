// QuickShot native screenshot helper for DSH screenshot-ask.
// Target: .NET Framework 4.x, C# 5, single file, zero external dependencies.
// Protocol contract: docs/protocol.md section 3.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace QuickShot
{
    internal static class Program
    {
        internal const string Version = "0.2.6";

        [STAThread]
        internal static int Main(string[] args)
        {
            bool selfTestRequested = Options.IsSelfTest(args);
            Options options;
            string parseError;
            if (!Options.TryParse(args, out options, out parseError))
            {
                if (selfTestRequested)
                {
                    SelfTest.WriteFailure(parseError);
                    return 1;
                }
                try { Console.Error.WriteLine(parseError); }
                catch (Exception) { }
                return 1;
            }

            if (options.SelfTest)
            {
                return SelfTest.Run(options.Hotkey);
            }

            Logger.Init(options.LogFile);
            Logger.Write("启动 QuickShot " + Version + "，参数: " + string.Join(" ", args));
            Dpi.Enable();

            bool createdNew;
            Mutex mutex = new Mutex(true, @"Local\dsh-screenshot-ask-helper", out createdNew);
            if (!createdNew)
            {
                Logger.Write("已有一个 QuickShot 实例正在运行，当前进程退出（退出码 0）。");
                return 0;
            }

            try
            {
                StatusWriter.Init(options.StatusFile);
                PrepareDirectories(options);
                StatusWriter.Write("starting", null, null);
                WritePidFile(options);

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += OnThreadException;
                AppDomain.CurrentDomain.UnhandledException += OnDomainException;

                HelperApp app = new HelperApp(options);
                Application.Run(app);
            }
            catch (Exception ex)
            {
                Logger.Exception("助手运行失败", ex);
                StatusWriter.Write("failed", "助手运行失败：" + ex.Message, null);
                return 1;
            }

            GC.KeepAlive(mutex);
            return 0;
        }

        private static void PrepareDirectories(Options options)
        {
            Directory.CreateDirectory(options.PendingDir);
            string statusDir = Path.GetDirectoryName(Path.GetFullPath(options.StatusFile));
            if (!string.IsNullOrEmpty(statusDir))
            {
                Directory.CreateDirectory(statusDir);
            }
            string triggerDir = Path.GetDirectoryName(Path.GetFullPath(options.TriggerFile));
            if (!string.IsNullOrEmpty(triggerDir))
            {
                Directory.CreateDirectory(triggerDir);
            }
        }

        private static void WritePidFile(Options options)
        {
            try
            {
                string statusDir = Path.GetDirectoryName(Path.GetFullPath(options.StatusFile));
                if (string.IsNullOrEmpty(statusDir))
                {
                    return;
                }
                string pidPath = Path.Combine(statusDir, "helper.pid");
                File.WriteAllText(pidPath, Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Logger.Write("写入 helper.pid 失败: " + ex.Message);
            }
        }

        private static void OnThreadException(object sender, ThreadExceptionEventArgs e)
        {
            Logger.Exception("UI 线程未处理异常", e.Exception);
            StatusWriter.Write("failed", "助手发生异常：" + e.Exception.Message, null);
        }

        private static void OnDomainException(object sender, UnhandledExceptionEventArgs e)
        {
            Exception exception = e.ExceptionObject as Exception;
            Logger.Exception("AppDomain 未处理异常", exception);
        }
    }

    internal sealed class Options
    {
        internal const string DefaultHotkey = "Alt+Shift+S";

        internal string PendingDir;
        internal string StatusFile;
        internal string TriggerFile;
        internal string Hotkey;
        internal string LogFile;
        internal int ParentPid = -1;
        internal bool SelfTest;

        internal static bool IsSelfTest(string[] args)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        internal static bool TryParse(string[] args, out Options options, out string error)
        {
            options = new Options();
            options.Hotkey = DefaultHotkey;
            error = null;

            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < args.Length; i++)
            {
                string argument = args[i];
                if (string.IsNullOrEmpty(argument))
                {
                    continue;
                }
                if (string.Equals(argument, "--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    options.SelfTest = true;
                    continue;
                }
                if (!argument.StartsWith("--", StringComparison.Ordinal))
                {
                    error = "无法识别的参数：" + argument;
                    return false;
                }
                string key;
                string value;
                int equals = argument.IndexOf('=');
                if (equals >= 0)
                {
                    key = argument.Substring(0, equals);
                    value = argument.Substring(equals + 1);
                }
                else
                {
                    key = argument;
                    if (i + 1 >= args.Length)
                    {
                        error = "参数 " + key + " 缺少取值。";
                        return false;
                    }
                    value = args[++i];
                }
                if (key == "--pending-dir" || key == "--status-file" || key == "--trigger-file" ||
                    key == "--hotkey" || key == "--parent-pid" || key == "--log")
                {
                    map[key.Substring(2)] = value;
                }
                else
                {
                    error = "未知参数：" + key;
                    return false;
                }
            }

            string hotkey;
            if (map.TryGetValue("hotkey", out hotkey) && !string.IsNullOrEmpty(hotkey))
            {
                options.Hotkey = hotkey;
            }

            if (options.SelfTest)
            {
                return true;
            }

            options.PendingDir = Get(map, "pending-dir");
            options.StatusFile = Get(map, "status-file");
            options.TriggerFile = Get(map, "trigger-file");
            options.LogFile = Get(map, "log");

            if (string.IsNullOrEmpty(options.PendingDir))
            {
                error = "缺少参数 --pending-dir。";
                return false;
            }
            if (string.IsNullOrEmpty(options.StatusFile))
            {
                error = "缺少参数 --status-file。";
                return false;
            }
            if (string.IsNullOrEmpty(options.TriggerFile))
            {
                error = "缺少参数 --trigger-file。";
                return false;
            }
            if (string.IsNullOrEmpty(options.LogFile))
            {
                error = "缺少参数 --log。";
                return false;
            }

            string parentPid;
            if (!map.TryGetValue("parent-pid", out parentPid) || string.IsNullOrEmpty(parentPid))
            {
                error = "缺少参数 --parent-pid。";
                return false;
            }
            int pid;
            if (!int.TryParse(parentPid, NumberStyles.Integer, CultureInfo.InvariantCulture, out pid) || pid <= 0)
            {
                error = "参数 --parent-pid 必须是正整数。";
                return false;
            }
            options.ParentPid = pid;
            return true;
        }

        private static string Get(Dictionary<string, string> map, string key)
        {
            string value;
            return map.TryGetValue(key, out value) ? value : null;
        }
    }

    internal static class Logger
    {
        private static readonly object Gate = new object();
        private static string logPath;

        internal static void Init(string path)
        {
            logPath = path;
            try
            {
                string directory = Path.GetDirectoryName(Path.GetFullPath(path));
                if (!string.IsNullOrEmpty(directory))
                {
                    Directory.CreateDirectory(directory);
                }
                File.AppendAllText(path, string.Empty, new UTF8Encoding(false));
            }
            catch (Exception)
            {
            }
        }

        internal static void Write(string message)
        {
            string path = logPath;
            if (string.IsNullOrEmpty(path))
            {
                return;
            }
            lock (Gate)
            {
                try
                {
                    string line = "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture) + "] " + message + Environment.NewLine;
                    File.AppendAllText(path, line, new UTF8Encoding(false));
                }
                catch (Exception)
                {
                }
            }
        }

        internal static void Exception(string context, Exception exception)
        {
            if (exception == null)
            {
                Write(context + "：未知异常。");
                return;
            }
            Write(context + "：" + exception.GetType().FullName + ": " + exception.Message + Environment.NewLine + exception.StackTrace);
        }
    }

    internal static class JsonText
    {
        internal static string Escape(string value)
        {
            if (value == null)
            {
                return string.Empty;
            }
            StringBuilder builder = new StringBuilder(value.Length + 8);
            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                switch (c)
                {
                    case '"':
                        builder.Append("\\\"");
                        break;
                    case '\\':
                        builder.Append("\\\\");
                        break;
                    case '\b':
                        builder.Append("\\b");
                        break;
                    case '\f':
                        builder.Append("\\f");
                        break;
                    case '\n':
                        builder.Append("\\n");
                        break;
                    case '\r':
                        builder.Append("\\r");
                        break;
                    case '\t':
                        builder.Append("\\t");
                        break;
                    default:
                        if (c < ' ')
                        {
                            builder.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        }
                        else
                        {
                            builder.Append(c);
                        }
                        break;
                }
            }
            return builder.ToString();
        }
    }

    internal static class StatusWriter
    {
        private static string statusPath;

        internal static void Init(string path)
        {
            statusPath = path;
        }

        internal static void Write(string state, string message, string file)
        {
            string path = statusPath;
            if (string.IsNullOrEmpty(path))
            {
                return;
            }
            StringBuilder builder = new StringBuilder();
            builder.Append("{\"state\":\"").Append(JsonText.Escape(state)).Append('"');
            if (message != null)
            {
                builder.Append(",\"message\":\"").Append(JsonText.Escape(message)).Append('"');
            }
            if (file != null)
            {
                builder.Append(",\"file\":\"").Append(JsonText.Escape(file)).Append('"');
            }
            builder.Append('}');
            WriteAtomic(path, builder.ToString());
        }

        internal static void WriteAtomic(string path, string content)
        {
            try
            {
                string directory = Path.GetDirectoryName(Path.GetFullPath(path));
                if (!string.IsNullOrEmpty(directory))
                {
                    Directory.CreateDirectory(directory);
                }
                string temporary = path + ".tmp";
                File.WriteAllText(temporary, content, new UTF8Encoding(false));
                if (File.Exists(path))
                {
                    try
                    {
                        File.Replace(temporary, path, null);
                    }
                    catch (Exception)
                    {
                        File.Copy(temporary, path, true);
                        try { File.Delete(temporary); }
                        catch (Exception) { }
                    }
                }
                else
                {
                    File.Move(temporary, path);
                }
            }
            catch (Exception ex)
            {
                Logger.Write("状态文件写入失败: " + ex.Message);
            }
        }
    }

    internal static class Dpi
    {
        internal static string Mode = "unaware";

        internal static void Enable()
        {
            try
            {
                if (NativeMethods.SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    Mode = "PerMonitorV2";
                    Logger.Write("DPI 感知已启用: PerMonitorV2");
                    return;
                }
            }
            catch (Exception)
            {
            }
            try
            {
                int result = NativeMethods.SetProcessDpiAwareness(2);
                if (result == 0)
                {
                    Mode = "PerMonitor";
                    Logger.Write("DPI 感知已启用: PerMonitor");
                    return;
                }
            }
            catch (Exception)
            {
            }
            try
            {
                if (NativeMethods.SetProcessDPIAware())
                {
                    Mode = "System";
                    Logger.Write("DPI 感知已启用: System");
                    return;
                }
            }
            catch (Exception)
            {
            }
            Logger.Write("DPI 感知无法启用，按系统默认处理。");
        }
    }

    internal static class NativeMethods
    {
        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        [DllImport("user32.dll")]
        internal static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        internal static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        internal static extern bool SetProcessDPIAware();

        [DllImport("shcore.dll")]
        internal static extern int SetProcessDpiAwareness(int value);

        [DllImport("user32.dll")]
        internal static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    }

    internal sealed class HotkeySpec
    {
        internal const string FormatError = "快捷键格式无效，请使用例如 Alt+Shift+S、Ctrl+Shift+S 或 F9。";

        internal bool Ctrl;
        internal bool Alt;
        internal bool Shift;
        internal bool Win;
        internal Keys Key;
        internal int VirtualKey;
        internal uint Modifiers;
        internal string Normalized;

        internal static bool TryParse(string text, out HotkeySpec spec, out string error)
        {
            spec = null;
            error = null;
            if (string.IsNullOrEmpty(text) || text.Trim().Length == 0)
            {
                error = FormatError;
                return false;
            }

            string[] rawParts = text.Split('+');
            if (rawParts.Length == 0 || rawParts.Length > 5)
            {
                error = FormatError;
                return false;
            }

            bool ctrl = false;
            bool alt = false;
            bool shift = false;
            bool win = false;
            for (int i = 0; i < rawParts.Length - 1; i++)
            {
                string part = rawParts[i].Trim().ToUpperInvariant();
                if (part.Length == 0)
                {
                    error = FormatError;
                    return false;
                }
                if (part == "CTRL" || part == "CONTROL")
                {
                    ctrl = true;
                }
                else if (part == "ALT")
                {
                    alt = true;
                }
                else if (part == "SHIFT")
                {
                    shift = true;
                }
                else if (part == "WIN" || part == "WINDOWS" || part == "META")
                {
                    win = true;
                }
                else
                {
                    error = FormatError;
                    return false;
                }
            }

            string keyText = rawParts[rawParts.Length - 1].Trim().ToUpperInvariant();
            if (keyText.Length == 0)
            {
                error = FormatError;
                return false;
            }

            Keys key;
            string display;
            bool isLetterOrDigit = false;
            if (keyText.Length == 1 && keyText[0] >= 'A' && keyText[0] <= 'Z')
            {
                key = (Keys)((int)Keys.A + (keyText[0] - 'A'));
                display = keyText;
                isLetterOrDigit = true;
            }
            else if (keyText.Length == 1 && keyText[0] >= '0' && keyText[0] <= '9')
            {
                key = (Keys)((int)Keys.D0 + (keyText[0] - '0'));
                display = keyText;
                isLetterOrDigit = true;
            }
            else if (keyText.Length >= 2 && keyText[0] == 'F')
            {
                int functionNumber;
                if (!int.TryParse(keyText.Substring(1), NumberStyles.Integer, CultureInfo.InvariantCulture, out functionNumber) ||
                    functionNumber < 1 || functionNumber > 24)
                {
                    error = FormatError;
                    return false;
                }
                key = (Keys)((int)Keys.F1 + functionNumber - 1);
                display = "F" + functionNumber.ToString(CultureInfo.InvariantCulture);
            }
            else if (keyText == "PRINTSCREEN")
            {
                key = Keys.PrintScreen;
                display = "PrintScreen";
            }
            else
            {
                error = FormatError;
                return false;
            }

            bool hasModifier = ctrl || alt || shift || win;
            if (isLetterOrDigit && !hasModifier)
            {
                error = FormatError;
                return false;
            }

            uint modifiers = 0;
            if (ctrl) modifiers |= 0x0002;
            if (alt) modifiers |= 0x0001;
            if (shift) modifiers |= 0x0004;
            if (win) modifiers |= 0x0008;
            modifiers |= 0x4000; // MOD_NOREPEAT

            List<string> normalizedParts = new List<string>();
            if (ctrl) normalizedParts.Add("Ctrl");
            if (alt) normalizedParts.Add("Alt");
            if (shift) normalizedParts.Add("Shift");
            if (win) normalizedParts.Add("Win");
            normalizedParts.Add(display);

            spec = new HotkeySpec();
            spec.Ctrl = ctrl;
            spec.Alt = alt;
            spec.Shift = shift;
            spec.Win = win;
            spec.Key = key;
            spec.VirtualKey = (int)key;
            spec.Modifiers = modifiers;
            spec.Normalized = string.Join("+", normalizedParts.ToArray());
            return true;
        }
    }

    internal sealed class HotkeyWindow : NativeWindow, IDisposable
    {
        internal event EventHandler HotkeyPressed;

        internal HotkeyWindow()
        {
            CreateParams parameters = new CreateParams();
            parameters.Caption = "QuickShotHotkeyWindow";
            parameters.Parent = new IntPtr(-3); // HWND_MESSAGE
            CreateHandle(parameters);
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == 0x0312) // WM_HOTKEY
            {
                EventHandler handler = HotkeyPressed;
                if (handler != null)
                {
                    handler(this, EventArgs.Empty);
                }
                return;
            }
            base.WndProc(ref message);
        }

        public void Dispose()
        {
            try
            {
                DestroyHandle();
            }
            catch (Exception)
            {
            }
        }
    }

    internal sealed class CaptureForm : Form
    {
        private readonly Bitmap screenshot;
        private readonly Rectangle virtualBounds;
        private readonly Font hintFont;
        private readonly Font sizeFont;
        private readonly Font buttonFont;
        private readonly System.Windows.Forms.Timer warningTimer;
        private readonly Size confirmLabelSize;
        private readonly Size cancelLabelSize;
        private const string ConfirmLabel = "确认";
        private const string CancelLabel = "取消";
        private Rectangle selection;
        private Rectangle confirmRect;
        private Rectangle cancelRect;
        private Point dragStart;
        private bool dragging;
        private bool confirmed;
        private string pressTarget = string.Empty;
        private string hoverTarget = string.Empty;
        private string warning = string.Empty;

        internal CaptureForm(Bitmap screenshot, Rectangle virtualBounds)
        {
            this.screenshot = screenshot;
            this.virtualBounds = virtualBounds;

            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = true;
            KeyPreview = true;
            DoubleBuffered = true;
            BackColor = Color.Black;
            Cursor = Cursors.Cross;
            Text = "截图提问";
            SetBounds(virtualBounds.Left, virtualBounds.Top, virtualBounds.Width, virtualBounds.Height);
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);

            hintFont = new Font("Microsoft YaHei UI", 13.5f, FontStyle.Regular, GraphicsUnit.Point);
            sizeFont = new Font("Consolas", 12f, FontStyle.Bold, GraphicsUnit.Point);
            buttonFont = new Font("Microsoft YaHei UI", 12f, FontStyle.Regular, GraphicsUnit.Point);
            confirmLabelSize = TextRenderer.MeasureText(ConfirmLabel, buttonFont);
            cancelLabelSize = TextRenderer.MeasureText(CancelLabel, buttonFont);

            warningTimer = new System.Windows.Forms.Timer();
            warningTimer.Interval = 2200;
            warningTimer.Tick += OnWarningTimerTick;
        }

        internal bool HasSelection
        {
            get { return selection.Width >= 8 && selection.Height >= 8; }
        }

        internal Rectangle Selection
        {
            get { return selection; }
        }

        internal bool Confirmed
        {
            get { return confirmed; }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams parameters = base.CreateParams;
                parameters.ExStyle |= 0x00000080; // WS_EX_TOOLWINDOW
                return parameters;
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Bounds = virtualBounds;
            Activate();
            Focus();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics graphics = e.Graphics;
            graphics.CompositingQuality = CompositingQuality.HighSpeed;
            graphics.InterpolationMode = InterpolationMode.NearestNeighbor;
            graphics.PixelOffsetMode = PixelOffsetMode.Half;
            graphics.SmoothingMode = SmoothingMode.None;

            graphics.DrawImageUnscaled(screenshot, 0, 0);
            using (SolidBrush overlay = new SolidBrush(Color.FromArgb(115, 0, 0, 0)))
            {
                graphics.FillRectangle(overlay, ClientRectangle);
            }

            if (selection.Width > 0 && selection.Height > 0)
            {
                Rectangle selected = selection;
                graphics.DrawImage(screenshot, selected, selected, GraphicsUnit.Pixel);
                using (Pen border = new Pen(Color.FromArgb(255, 0, 174, 255), 2f))
                {
                    border.Alignment = PenAlignment.Inset;
                    graphics.DrawRectangle(border, selected.X, selected.Y, Math.Max(0, selected.Width - 1), Math.Max(0, selected.Height - 1));
                }
                DrawSizeBadge(graphics, selected);
                LayoutButtons(selected);
                DrawButton(graphics, confirmRect, ConfirmLabel, confirmLabelSize, true);
                DrawButton(graphics, cancelRect, CancelLabel, cancelLabelSize, false);
            }

            DrawHint(graphics);
        }

        /// <summary>
        /// 把「确认 / 取消」两个按钮摆在选区下方（下方放不下就挪到选区内侧底部），
        /// 这样松手就能直接点，不必再按 Enter。
        /// </summary>
        private void LayoutButtons(Rectangle selected)
        {
            const int gap = 10;
            const int padX = 18;
            const int height = 30;
            int confirmWidth = Math.Max(72, confirmLabelSize.Width + padX * 2);
            int cancelWidth = Math.Max(72, cancelLabelSize.Width + padX * 2);
            int totalWidth = confirmWidth + gap + cancelWidth;

            int x = selected.Right - totalWidth;
            if (x < 4) x = 4;
            if (x + totalWidth > ClientSize.Width - 4) x = Math.Max(4, ClientSize.Width - totalWidth - 4);

            int y = selected.Bottom + 8;
            if (y + height > ClientSize.Height - 4)
            {
                y = selected.Bottom - height - 8;
                if (y < 4) y = Math.Max(4, selected.Top + 8);
            }

            confirmRect = new Rectangle(x, y, confirmWidth, height);
            cancelRect = new Rectangle(x + confirmWidth + gap, y, cancelWidth, height);
        }

        private void DrawButton(Graphics graphics, Rectangle rect, string label, Size labelSize, bool primary)
        {
            bool hot = string.Equals(hoverTarget, label, StringComparison.Ordinal);
            Color fill = primary
                ? (hot ? Color.FromArgb(255, 0, 196, 255) : Color.FromArgb(235, 0, 150, 230))
                : (hot ? Color.FromArgb(235, 60, 60, 60) : Color.FromArgb(215, 30, 30, 30));
            using (SolidBrush background = new SolidBrush(fill))
            {
                graphics.FillRectangle(background, rect);
            }
            using (Pen border = new Pen(primary ? Color.FromArgb(255, 0, 174, 255) : Color.FromArgb(170, 150, 150, 150)))
            {
                graphics.DrawRectangle(border, rect.X, rect.Y, Math.Max(0, rect.Width - 1), Math.Max(0, rect.Height - 1));
            }
            using (StringFormat format = new StringFormat())
            {
                format.Alignment = StringAlignment.Center;
                format.LineAlignment = StringAlignment.Center;
                using (SolidBrush textBrush = new SolidBrush(Color.White))
                {
                    graphics.DrawString(label, buttonFont, textBrush, rect, format);
                }
            }
        }

        private void DrawSizeBadge(Graphics graphics, Rectangle selected)
        {
            string text = selected.Width.ToString(CultureInfo.InvariantCulture) + " × " + selected.Height.ToString(CultureInfo.InvariantCulture);
            SizeF measured = graphics.MeasureString(text, sizeFont);
            float width = measured.Width + 18f;
            float height = measured.Height + 10f;
            float x = selected.X;
            float y = selected.Y - height - 8f;
            if (y < 4f)
            {
                y = selected.Y + 8f;
            }
            if (x + width > ClientSize.Width - 4f)
            {
                x = ClientSize.Width - width - 4f;
            }
            if (x < 4f)
            {
                x = 4f;
            }
            using (SolidBrush background = new SolidBrush(Color.FromArgb(200, 0, 0, 0)))
            {
                graphics.FillRectangle(background, x, y, width, height);
            }
            using (Pen border = new Pen(Color.FromArgb(160, 0, 174, 255)))
            {
                graphics.DrawRectangle(border, x, y, width, height);
            }
            using (SolidBrush textBrush = new SolidBrush(Color.FromArgb(255, 255, 255, 255)))
            {
                graphics.DrawString(text, sizeFont, textBrush, x + 9f, y + 5f);
            }
        }

        private void DrawHint(Graphics graphics)
        {
            string text = string.IsNullOrEmpty(warning)
                ? "拖动框选区域，点「确认」或按 Enter 完成，Esc 取消；方向键微调"
                : warning;
            SizeF measured = graphics.MeasureString(text, hintFont);
            float width = measured.Width + 40f;
            float height = measured.Height + 20f;
            float x = (ClientSize.Width - width) / 2f;
            float y = 22f;
            if (x < 4f)
            {
                x = 4f;
            }
            using (SolidBrush background = new SolidBrush(Color.FromArgb(185, 0, 0, 0)))
            {
                graphics.FillRectangle(background, x, y, width, height);
            }
            using (Pen border = new Pen(Color.FromArgb(130, 0, 174, 255)))
            {
                graphics.DrawRectangle(border, x, y, width, height);
            }
            using (StringFormat format = new StringFormat())
            {
                format.Alignment = StringAlignment.Center;
                format.LineAlignment = StringAlignment.Center;
                using (SolidBrush textBrush = new SolidBrush(string.IsNullOrEmpty(warning) ? Color.White : Color.FromArgb(255, 255, 140)))
                {
                    graphics.DrawString(text, hintFont, textBrush, new RectangleF(x, y, width, height), format);
                }
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left)
            {
                return;
            }
            // 先看是否点在按钮上：确认/取消要能直接用鼠标点，不必再按 Enter。
            if (confirmRect.Contains(e.Location))
            {
                pressTarget = ConfirmLabel;
                Invalidate();
                return;
            }
            if (cancelRect.Contains(e.Location))
            {
                pressTarget = CancelLabel;
                Invalidate();
                return;
            }
            dragStart = ClampPoint(e.Location);
            dragging = true;
            pressTarget = string.Empty;
            hoverTarget = string.Empty;
            Cursor = Cursors.Cross;
            confirmRect = Rectangle.Empty;
            cancelRect = Rectangle.Empty;
            selection = new Rectangle(dragStart.X, dragStart.Y, 1, 1);
            Invalidate();
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (dragging)
            {
                Point current = ClampPoint(e.Location);
                selection = Normalize(dragStart, current);
                Invalidate();
                return;
            }
            string hover = confirmRect.Contains(e.Location)
                ? ConfirmLabel
                : (cancelRect.Contains(e.Location) ? CancelLabel : string.Empty);
            if (!string.Equals(hover, hoverTarget, StringComparison.Ordinal))
            {
                hoverTarget = hover;
                Cursor = hover.Length > 0 ? Cursors.Hand : Cursors.Cross;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (e.Button != MouseButtons.Left)
            {
                return;
            }
            if (pressTarget.Length > 0)
            {
                string target = pressTarget;
                pressTarget = string.Empty;
                if (target == ConfirmLabel && confirmRect.Contains(e.Location))
                {
                    TryConfirm();
                }
                else if (target == CancelLabel && cancelRect.Contains(e.Location))
                {
                    CancelCapture();
                }
                Invalidate();
                return;
            }
            if (!dragging)
            {
                return;
            }
            dragging = false;
            if (selection.Width < 3 && selection.Height < 3)
            {
                selection = Rectangle.Empty;
                confirmRect = Rectangle.Empty;
                cancelRect = Rectangle.Empty;
            }
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (hoverTarget.Length > 0)
            {
                hoverTarget = string.Empty;
                Cursor = Cursors.Cross;
                Invalidate();
            }
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape)
            {
                CancelCapture();
                e.Handled = true;
                e.SuppressKeyPress = true;
                return;
            }
            if (e.KeyCode == Keys.Enter)
            {
                TryConfirm();
                e.Handled = true;
                e.SuppressKeyPress = true;
                return;
            }
            if (e.Control && e.KeyCode == Keys.A)
            {
                selection = new Rectangle(0, 0, screenshot.Width, screenshot.Height);
                Invalidate();
                e.Handled = true;
                e.SuppressKeyPress = true;
                return;
            }

            int dx = 0;
            int dy = 0;
            if (e.KeyCode == Keys.Left) dx = -1;
            else if (e.KeyCode == Keys.Right) dx = 1;
            else if (e.KeyCode == Keys.Up) dy = -1;
            else if (e.KeyCode == Keys.Down) dy = 1;
            else return;

            if (selection.Width <= 0 || selection.Height <= 0)
            {
                return;
            }
            if (e.Shift)
            {
                ResizeSelection(dx, dy);
            }
            else
            {
                MoveSelection(dx, dy);
            }
            Invalidate();
            e.Handled = true;
            e.SuppressKeyPress = true;
        }

        private Point ClampPoint(Point point)
        {
            int x = Math.Max(0, Math.Min(point.X, screenshot.Width - 1));
            int y = Math.Max(0, Math.Min(point.Y, screenshot.Height - 1));
            return new Point(x, y);
        }

        private static Rectangle Normalize(Point first, Point second)
        {
            int left = Math.Min(first.X, second.X);
            int top = Math.Min(first.Y, second.Y);
            int width = Math.Abs(first.X - second.X) + 1;
            int height = Math.Abs(first.Y - second.Y) + 1;
            return new Rectangle(left, top, width, height);
        }

        private void MoveSelection(int dx, int dy)
        {
            int x = selection.X + dx;
            int y = selection.Y + dy;
            x = Math.Max(0, Math.Min(x, screenshot.Width - selection.Width));
            y = Math.Max(0, Math.Min(y, screenshot.Height - selection.Height));
            selection = new Rectangle(x, y, selection.Width, selection.Height);
        }

        private void ResizeSelection(int dx, int dy)
        {
            int width = selection.Width + dx;
            int height = selection.Height + dy;
            if (width < 1) width = 1;
            if (height < 1) height = 1;
            if (selection.X + width > screenshot.Width) width = screenshot.Width - selection.X;
            if (selection.Y + height > screenshot.Height) height = screenshot.Height - selection.Y;
            selection = new Rectangle(selection.X, selection.Y, Math.Max(1, width), Math.Max(1, height));
        }

        private void TryConfirm()
        {
            if (selection.Width < 8 || selection.Height < 8)
            {
                warning = "选区太小，至少需要 8×8 像素。";
                warningTimer.Stop();
                warningTimer.Start();
                Invalidate();
                return;
            }
            confirmed = true;
            DialogResult = DialogResult.OK;
        }

        private void CancelCapture()
        {
            confirmed = false;
            DialogResult = DialogResult.Cancel;
        }

        private void OnWarningTimerTick(object sender, EventArgs e)
        {
            warningTimer.Stop();
            warning = string.Empty;
            Invalidate();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                warningTimer.Dispose();
                hintFont.Dispose();
                sizeFont.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class SavedCapture
    {
        internal string FileName;
        internal string MediaType;
        internal int Width;
        internal int Height;
        internal int Bytes;
    }

    internal sealed class HelperApp : ApplicationContext
    {
        private const int MaxSide = 2048;
        private const int MaxBytes = 4194304; // 4 MiB
        private const int CaptureHeartbeatMs = 2000; // 截图期间刷新状态，避免宿主判定状态过期
        private const int HotkeyId = 0x5153;

        private readonly Options options;
        private readonly HotkeyWindow hotkeyWindow;
        private readonly System.Windows.Forms.Timer hotkeyRetryTimer;
        private readonly System.Windows.Forms.Timer triggerTimer;
        private readonly System.Windows.Forms.Timer watchdogTimer;
        private readonly System.Windows.Forms.Timer statusTimer;

        private HotkeySpec hotkeySpec;
        private bool hotkeyRegistered;
        private string hotkeyErrorMessage;
        private bool capturing;
        private bool captureHeartbeat;
        private bool cleanedUp;
        private string lastTrigger = string.Empty;

        internal HelperApp(Options options)
        {
            this.options = options;
            this.lastTrigger = ReadTriggerContent();

            hotkeyWindow = new HotkeyWindow();
            hotkeyWindow.HotkeyPressed += OnHotkeyPressed;

            hotkeyRetryTimer = new System.Windows.Forms.Timer();
            hotkeyRetryTimer.Interval = 3000;
            hotkeyRetryTimer.Tick += OnHotkeyRetryTick;

            triggerTimer = new System.Windows.Forms.Timer();
            triggerTimer.Interval = 150;
            triggerTimer.Tick += OnTriggerTick;

            watchdogTimer = new System.Windows.Forms.Timer();
            watchdogTimer.Interval = 2000;
            watchdogTimer.Tick += OnWatchdogTick;

            statusTimer = new System.Windows.Forms.Timer();
            statusTimer.Tick += OnStatusTimerTick;

            Logger.Write("截图限制: 最长边 ≤ " + MaxSide + "px，文件 ≤ " + MaxBytes + " 字节；超限时高质量缩小，PNG 仍超限改用 JPEG(85)。");
            TryRegisterHotkey(true);
            triggerTimer.Start();
            if (options.ParentPid > 0)
            {
                watchdogTimer.Start();
            }
        }

        private void TryRegisterHotkey(bool firstAttempt)
        {
            if (hotkeyRegistered)
            {
                return;
            }
            HotkeySpec spec;
            string error;
            if (!HotkeySpec.TryParse(options.Hotkey, out spec, out error))
            {
                hotkeyErrorMessage = error;
                Logger.Write("热键解析失败: " + error);
                StatusWriter.Write("failed", error, null);
                if (hotkeyRetryTimer.Enabled == false)
                {
                    hotkeyRetryTimer.Start();
                }
                return;
            }

            if (NativeMethods.RegisterHotKey(hotkeyWindow.Handle, HotkeyId, spec.Modifiers, (uint)spec.VirtualKey))
            {
                hotkeySpec = spec;
                hotkeyRegistered = true;
                hotkeyErrorMessage = null;
                hotkeyRetryTimer.Stop();
                Logger.Write((firstAttempt ? "热键注册成功: " : "热键重试注册成功: ") + spec.Normalized);
                StatusWriter.Write("ready", null, null);
                return;
            }

            int errorCode = Marshal.GetLastWin32Error();
            hotkeyErrorMessage = "热键 " + spec.Normalized + " 注册失败（可能已被其他程序占用），将每 3 秒自动重试。";
            Logger.Write(hotkeyErrorMessage + " Win32 错误码: " + errorCode.ToString(CultureInfo.InvariantCulture));
            StatusWriter.Write("failed", hotkeyErrorMessage, null);
            if (hotkeyRetryTimer.Enabled == false)
            {
                hotkeyRetryTimer.Start();
            }
        }

        private void OnHotkeyRetryTick(object sender, EventArgs e)
        {
            if (capturing || hotkeyRegistered)
            {
                if (hotkeyRegistered)
                {
                    hotkeyRetryTimer.Stop();
                }
                return;
            }
            TryRegisterHotkey(false);
        }

        private void OnHotkeyPressed(object sender, EventArgs e)
        {
            if (capturing)
            {
                Logger.Write("截图进行中，忽略热键触发。");
                return;
            }
            Logger.Write("全局热键触发截图。");
            BeginCapture();
        }

        private void OnTriggerTick(object sender, EventArgs e)
        {
            if (capturing)
            {
                return;
            }
            string content = ReadTriggerContent();
            if (content == null)
            {
                return;
            }
            content = content.Trim();
            if (content.Length == 0)
            {
                return;
            }
            if (content != lastTrigger)
            {
                lastTrigger = content;
                Logger.Write("触发文件内容变化（" + content + "），开始截图。");
                BeginCapture();
            }
        }

        private string ReadTriggerContent()
        {
            try
            {
                if (!File.Exists(options.TriggerFile))
                {
                    return null;
                }
                using (FileStream stream = new FileStream(options.TriggerFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8, true))
                {
                    return reader.ReadToEnd();
                }
            }
            catch (IOException)
            {
                return null;
            }
            catch (UnauthorizedAccessException)
            {
                return null;
            }
        }

        private void OnWatchdogTick(object sender, EventArgs e)
        {
            if (options.ParentPid <= 0)
            {
                return;
            }
            try
            {
                using (Process process = Process.GetProcessById(options.ParentPid))
                {
                    if (process.HasExited)
                    {
                        ShutdownByWatchdog();
                    }
                }
            }
            catch (ArgumentException)
            {
                ShutdownByWatchdog();
            }
            catch (InvalidOperationException)
            {
                ShutdownByWatchdog();
            }
            catch (Exception ex)
            {
                Logger.Write("看门狗检查失败: " + ex.Message);
            }
        }

        private void ShutdownByWatchdog()
        {
            Logger.Write("看门狗: 父进程 " + options.ParentPid.ToString(CultureInfo.InvariantCulture) + " 已退出，助手退出。");
            Cleanup();
            Environment.Exit(0);
        }

        private void BeginCapture()
        {
            if (capturing)
            {
                return;
            }
            capturing = true;
            captureHeartbeat = true;
            statusTimer.Stop();
            statusTimer.Interval = CaptureHeartbeatMs;
            statusTimer.Start();
            Stopwatch stopwatch = Stopwatch.StartNew();
            IntPtr previousForeground = NativeMethods.GetForegroundWindow();
            Logger.Write("开始截图。");
            StatusWriter.Write("capturing", null, null);

            try
            {
                Rectangle virtualBounds = SystemInformation.VirtualScreen;
                LogScreens(virtualBounds);
                using (Bitmap screen = CaptureVirtualScreen(virtualBounds))
                using (CaptureForm form = new CaptureForm(screen, virtualBounds))
                {
                    DialogResult result = form.ShowDialog();
                    captureHeartbeat = false;
                    if (result == DialogResult.OK && form.HasSelection)
                    {
                        Rectangle selection = form.Selection;
                        Logger.Write("选区确认: X=" + selection.X + " Y=" + selection.Y + " W=" + selection.Width + " H=" + selection.Height);
                        SavedCapture saved = SaveCapture(screen, selection);
                        StatusWriter.Write("captured", null, saved.FileName);
                        ScheduleIdleStatus(600);
                        Logger.Write("截图完成: " + saved.FileName + " " + saved.Width + "×" + saved.Height + " " + saved.Bytes + " 字节 " + saved.MediaType);
                    }
                    else
                    {
                        Logger.Write("截图已取消，未保存文件。");
                        WriteIdleStatus();
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Exception("截图失败", ex);
                StatusWriter.Write("failed", "截图失败：" + ex.Message, null);
                ScheduleIdleStatus(1500);
            }
            finally
            {
                if (previousForeground != IntPtr.Zero)
                {
                    NativeMethods.SetForegroundWindow(previousForeground);
                }
                capturing = false;
                captureHeartbeat = false;
                stopwatch.Stop();
                Logger.Write("截图流程结束，耗时 " + stopwatch.ElapsedMilliseconds.ToString(CultureInfo.InvariantCulture) + " ms。");
            }
        }

        private static void LogScreens(Rectangle virtualBounds)
        {
            try
            {
                Screen[] screens = Screen.AllScreens;
                Logger.Write("虚拟屏幕: X=" + virtualBounds.X + " Y=" + virtualBounds.Y + " W=" + virtualBounds.Width + " H=" + virtualBounds.Height + "，显示器数量: " + screens.Length);
                for (int i = 0; i < screens.Length; i++)
                {
                    Logger.Write("显示器[" + i + "]: " + screens[i].DeviceName + " " + screens[i].Bounds + " 主屏=" + screens[i].Primary);
                }
            }
            catch (Exception ex)
            {
                Logger.Write("枚举显示器失败: " + ex.Message);
            }
        }

        private static Bitmap CaptureVirtualScreen(Rectangle virtualBounds)
        {
            Bitmap bitmap = new Bitmap(virtualBounds.Width, virtualBounds.Height, PixelFormat.Format32bppArgb);
            try
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    Screen[] screens = Screen.AllScreens;
                    for (int i = 0; i < screens.Length; i++)
                    {
                        Rectangle bounds = screens[i].Bounds;
                        graphics.CopyFromScreen(
                            bounds.Left,
                            bounds.Top,
                            bounds.Left - virtualBounds.Left,
                            bounds.Top - virtualBounds.Top,
                            bounds.Size,
                            CopyPixelOperation.SourceCopy);
                    }
                }
                return bitmap;
            }
            catch (Exception)
            {
                bitmap.Dispose();
                throw;
            }
        }

        private SavedCapture SaveCapture(Bitmap screen, Rectangle selection)
        {
            Rectangle screenBounds = new Rectangle(0, 0, screen.Width, screen.Height);
            selection.Intersect(screenBounds);
            if (selection.Width < 8 || selection.Height < 8)
            {
                throw new InvalidOperationException("选区太小，至少需要 8×8 像素。");
            }

            string id = NewId();
            Bitmap result = screen.Clone(selection, PixelFormat.Format32bppArgb);
            try
            {
                int originalWidth = result.Width;
                int originalHeight = result.Height;
                if (result.Width > MaxSide || result.Height > MaxSide)
                {
                    double scale = Math.Min((double)MaxSide / result.Width, (double)MaxSide / result.Height);
                    int width = Math.Max(1, (int)Math.Round(result.Width * scale));
                    int height = Math.Max(1, (int)Math.Round(result.Height * scale));
                    Bitmap resized = ResizeHighQuality(result, width, height);
                    result.Dispose();
                    result = resized;
                    Logger.Write("截图尺寸 " + originalWidth + "×" + originalHeight + " 超过最长边 " + MaxSide + " px，已高质量缩小到 " + result.Width + "×" + result.Height + "。");
                }

                byte[] png = EncodePng(result);
                byte[] output = png;
                string extension = ".png";
                string mediaType = "image/png";

                if (png.Length > MaxBytes)
                {
                    Logger.Write("PNG 编码为 " + png.Length + " 字节，超过 " + MaxBytes + " 字节限制，改存 JPEG（质量 85）。");
                    byte[] jpeg = EncodeJpeg(result, 85L);
                    int guard = 0;
                    while (jpeg.Length > MaxBytes && guard < 12)
                    {
                        double factor = Math.Sqrt((double)MaxBytes / jpeg.Length) * 0.92;
                        if (factor > 0.95) factor = 0.95;
                        if (factor < 0.5) factor = 0.5;
                        int width = Math.Max(1, (int)Math.Floor(result.Width * factor));
                        int height = Math.Max(1, (int)Math.Floor(result.Height * factor));
                        if (width == result.Width && height == result.Height)
                        {
                            width = Math.Max(1, result.Width - 1);
                            height = Math.Max(1, result.Height - 1);
                        }
                        Bitmap smaller = ResizeHighQuality(result, width, height);
                        result.Dispose();
                        result = smaller;
                        jpeg = EncodeJpeg(result, 85L);
                        guard++;
                        Logger.Write("JPEG 仍超过限制，继续缩小到 " + result.Width + "×" + result.Height + "（" + jpeg.Length + " 字节）。");
                    }
                    output = jpeg;
                    extension = ".jpg";
                    mediaType = "image/jpeg";
                }

                if (output.Length > MaxBytes)
                {
                    throw new InvalidOperationException("无法把截图压缩到 4 MiB 以内。");
                }

                string fileName = id + extension;
                string imagePath = Path.Combine(options.PendingDir, fileName);
                string jsonPath = Path.Combine(options.PendingDir, id + ".json");
                File.WriteAllBytes(imagePath, output);

                string createdAt = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
                string json = "{\"mediaType\":\"" + JsonText.Escape(mediaType) +
                    "\",\"width\":" + result.Width.ToString(CultureInfo.InvariantCulture) +
                    ",\"height\":" + result.Height.ToString(CultureInfo.InvariantCulture) +
                    ",\"createdAt\":\"" + createdAt + "\"}";
                StatusWriter.WriteAtomic(jsonPath, json);

                Logger.Write("截图文件已写入: " + imagePath + "（" + result.Width + "×" + result.Height + "，" + output.Length + " 字节，" + mediaType + "）");

                SavedCapture saved = new SavedCapture();
                saved.FileName = fileName;
                saved.MediaType = mediaType;
                saved.Width = result.Width;
                saved.Height = result.Height;
                saved.Bytes = output.Length;
                return saved;
            }
            finally
            {
                result.Dispose();
            }
        }

        private static string NewId()
        {
            return DateTime.Now.ToString("yyyyMMdd-HHmmss-fff", CultureInfo.InvariantCulture) +
                "-" + Guid.NewGuid().ToString("N").Substring(0, 4);
        }

        private static byte[] EncodePng(Bitmap bitmap)
        {
            using (MemoryStream stream = new MemoryStream())
            {
                bitmap.Save(stream, ImageFormat.Png);
                return stream.ToArray();
            }
        }

        private static byte[] EncodeJpeg(Bitmap bitmap, long quality)
        {
            ImageCodecInfo encoder = null;
            ImageCodecInfo[] encoders = ImageCodecInfo.GetImageEncoders();
            for (int i = 0; i < encoders.Length; i++)
            {
                if (encoders[i].FormatID == ImageFormat.Jpeg.Guid)
                {
                    encoder = encoders[i];
                    break;
                }
            }
            if (encoder == null)
            {
                throw new InvalidOperationException("系统缺少 JPEG 编码器。");
            }
            using (MemoryStream stream = new MemoryStream())
            {
                using (EncoderParameters parameters = new EncoderParameters(1))
                {
                    parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
                    bitmap.Save(stream, encoder, parameters);
                }
                return stream.ToArray();
            }
        }

        private static Bitmap ResizeHighQuality(Bitmap source, int width, int height)
        {
            Bitmap target = new Bitmap(width, height, PixelFormat.Format32bppArgb);
            try
            {
                using (Graphics graphics = Graphics.FromImage(target))
                {
                    graphics.CompositingMode = CompositingMode.SourceCopy;
                    graphics.CompositingQuality = CompositingQuality.HighQuality;
                    graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    graphics.SmoothingMode = SmoothingMode.HighQuality;
                    graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    using (ImageAttributes attributes = new ImageAttributes())
                    {
                        attributes.SetWrapMode(WrapMode.TileFlipXY);
                        graphics.DrawImage(source, new Rectangle(0, 0, width, height), 0, 0, source.Width, source.Height, GraphicsUnit.Pixel, attributes);
                    }
                }
                return target;
            }
            catch (Exception)
            {
                target.Dispose();
                throw;
            }
        }

        private void ScheduleIdleStatus(int delayMilliseconds)
        {
            statusTimer.Stop();
            statusTimer.Interval = Math.Max(50, delayMilliseconds);
            statusTimer.Start();
        }

        private void OnStatusTimerTick(object sender, EventArgs e)
        {
            statusTimer.Stop();
            if (captureHeartbeat)
            {
                // 截图遮罩可能停留很久，持续刷新 capturing 状态，宿主才不会把助手当作卡死重启。
                StatusWriter.Write("capturing", null, null);
                statusTimer.Interval = CaptureHeartbeatMs;
                statusTimer.Start();
                return;
            }
            WriteIdleStatus();
        }

        private void WriteIdleStatus()
        {
            if (hotkeyRegistered)
            {
                StatusWriter.Write("ready", null, null);
            }
            else
            {
                StatusWriter.Write("failed", hotkeyErrorMessage, null);
            }
        }

        private void Cleanup()
        {
            if (cleanedUp)
            {
                return;
            }
            cleanedUp = true;
            try { triggerTimer.Stop(); triggerTimer.Dispose(); }
            catch (Exception) { }
            try { watchdogTimer.Stop(); watchdogTimer.Dispose(); }
            catch (Exception) { }
            try { hotkeyRetryTimer.Stop(); hotkeyRetryTimer.Dispose(); }
            catch (Exception) { }
            try { statusTimer.Stop(); statusTimer.Dispose(); }
            catch (Exception) { }
            try
            {
                if (hotkeyRegistered && hotkeyWindow != null)
                {
                    NativeMethods.UnregisterHotKey(hotkeyWindow.Handle, HotkeyId);
                }
            }
            catch (Exception) { }
            try
            {
                if (hotkeyWindow != null)
                {
                    hotkeyWindow.Dispose();
                }
            }
            catch (Exception) { }
        }

        protected override void ExitThreadCore()
        {
            Cleanup();
            base.ExitThreadCore();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                Cleanup();
            }
            base.Dispose(disposing);
        }
    }

    internal static class SelfTest
    {
        private const int SelfTestHotkeyId = 0x5154;

        internal static int Run(string hotkeyText)
        {
            Dpi.Enable();
            HotkeySpec spec;
            string error;
            if (!HotkeySpec.TryParse(hotkeyText, out spec, out error))
            {
                WriteFailure(error);
                return 1;
            }

            HotkeyWindow window = null;
            bool registered = false;
            // 自检可能和正在运行的助手同时存在：热键被占用属于正常现象，
            // 因此只报告 hotkeyFree，不把它当作失败。
            try
            {
                window = new HotkeyWindow();
                if (NativeMethods.RegisterHotKey(window.Handle, SelfTestHotkeyId, spec.Modifiers, (uint)spec.VirtualKey))
                {
                    registered = true;
                }
                int screens = Screen.AllScreens.Length;
                string json = "{\"ok\":true,\"version\":\"" + Program.Version +
                    "\",\"hotkey\":\"" + JsonText.Escape(spec.Normalized) +
                    "\",\"hotkeyFree\":" + (registered ? "true" : "false") +
                    ",\"platform\":\"windows\",\"screens\":" + screens.ToString(CultureInfo.InvariantCulture) + "}";
                WriteLine(json);
                return 0;
            }
            catch (Exception ex)
            {
                WriteFailure("self-test 失败：" + ex.Message);
                return 1;
            }
            finally
            {
                if (registered)
                {
                    try { NativeMethods.UnregisterHotKey(window.Handle, SelfTestHotkeyId); }
                    catch (Exception) { }
                }
                if (window != null)
                {
                    window.Dispose();
                }
            }
        }

        internal static void WriteFailure(string message)
        {
            WriteLine("{\"ok\":false,\"error\":\"" + JsonText.Escape(string.IsNullOrEmpty(message) ? "未知错误" : message) + "\"}");
        }

        private static void WriteLine(string text)
        {
            try
            {
                Stream stream = Console.OpenStandardOutput();
                byte[] bytes = new UTF8Encoding(false).GetBytes(text + "\r\n");
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush();
            }
            catch (Exception)
            {
                try { Console.WriteLine(text); }
                catch (Exception) { }
            }
        }
    }
}
