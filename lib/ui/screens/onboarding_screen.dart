import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import '../../ui/components/onboarding_illustration.dart';
import '../../ui/components/pressable.dart';
import 'shell_screen.dart';

const Color _ink = Color(0xFF141414);
const Color _pageBackground = Color(0xFFF2F1EE);
const Color _sheetPaper = Color(0xFFFFFCF7);

/// First-run walkthrough: three full-screen pastel poster cards with stacked
/// display type, marker-style code-drawn artwork and a permission hand-off.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> with TickerProviderStateMixin, WidgetsBindingObserver {
  final PageController _controller = PageController();
  late final AnimationController _float;
  int _page = 0;
  bool _finishing = false;
  bool _floatStarted = false;
  Completer<void>? _resumeWaiter;

  static const _slides = [
    _Slide(
      scene: OnboardingScene.picks,
      title: 'Pick\nBrave',
      body: 'Browse **hand-picked Android apps** and games. No noisy ads or fake rankings — just good software.',
      color: Color(0xFFF6C9CC),
      buttonLabel: 'Next',
    ),
    _Slide(
      scene: OnboardingScene.verified,
      title: 'Wise\nSteps',
      body: 'Every release comes from a **trusted GitHub asset** and is checked against its SHA-256 checksum before install.',
      color: Color(0xFFE9F2C6),
      buttonLabel: 'Next',
    ),
    _Slide(
      scene: OnboardingScene.keep,
      title: 'Stay\nSafe',
      body: 'Save favourites, follow your downloads, and let **verified updates** install automatically on your phone.',
      color: Color(0xFFFADCC4),
      buttonLabel: 'Get started',
    ),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _float = AnimationController(vsync: this, duration: const Duration(milliseconds: 760));
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      final waiter = _resumeWaiter;
      if (waiter != null && !waiter.isCompleted) waiter.complete();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_floatStarted) {
      _floatStarted = true;
      if (!AppMotion.reduced(context)) _float.forward();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _float.dispose();
    _controller.dispose();
    super.dispose();
  }

  /// Opens Android's "Install unknown apps" screen and waits for the user to
  /// come back, so the notification prompt is not lost underneath Settings.
  Future<void> _requestInstallAccessAndWait() async {
    final native = AppServices.instance.nativeBridge;
    if (await native.canInstallPackages()) return;
    final waiter = Completer<void>();
    _resumeWaiter = waiter;
    final opened = await native.requestInstallPermission();
    if (!opened) {
      _resumeWaiter = null;
      return;
    }
    await waiter.future.timeout(const Duration(seconds: 90), onTimeout: () {});
    _resumeWaiter = null;
  }

  Future<void> _finishAndEnter() async {
    if (_finishing) return;
    setState(() => _finishing = true);
    await AppServices.instance.preferences.completeOnboarding();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MeowPackPageRoute(builder: (_) => const ShellScreen()),
    );
  }

  void _next() {
    if (_finishing) return;
    if (_page >= _slides.length - 1) {
      _presentPermissions();
    } else {
      AppHaptics.select();
      _controller.nextPage(
        duration: AppMotion.reduced(context) ? Duration.zero : const Duration(milliseconds: 440),
        curve: Curves.easeOutCubic,
      );
    }
  }

  Future<void> _presentPermissions() async {
    if (_finishing) return;
    AppHaptics.tap();
    var autoUpdate = true;
    final choice = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      sheetAnimationStyle: const AnimationStyle(
        duration: AppMotion.normal,
        reverseDuration: AppMotion.fast,
      ),
      builder: (sheetContext) {
        return StatefulBuilder(
          builder: (context, setSheetState) {
            final bottom = MediaQuery.viewInsetsOf(context).bottom;
            return Padding(
              padding: EdgeInsets.fromLTRB(12, 0, 12, 12 + bottom),
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: 1),
                duration: AppMotion.reduced(context) ? Duration.zero : const Duration(milliseconds: 360),
                curve: Curves.easeOutCubic,
                builder: (context, t, child) => Opacity(
                  opacity: t,
                  child: Transform.translate(offset: Offset(0, 18 * (1 - t)), child: child),
                ),
                child: Container(
                  decoration: BoxDecoration(
                    color: _sheetPaper,
                    borderRadius: BorderRadius.circular(30),
                    boxShadow: const [
                      BoxShadow(color: Color(0x29141414), blurRadius: 34, offset: Offset(0, -8)),
                    ],
                  ),
                  padding: const EdgeInsets.fromLTRB(22, 18, 22, 20),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(width: 26, height: 3.5, decoration: BoxDecoration(color: _ink, borderRadius: BorderRadius.circular(2))),
                          const SizedBox(width: 6),
                          Container(width: 26, height: 3.5, decoration: BoxDecoration(color: _ink.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(2))),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Text('Set up your phone', style: AppText.sans(25, weight: FontWeight.w800, color: _ink, height: 1.05, letterSpacing: -0.9)),
                      const SizedBox(height: 8),
                      Text(
                        'Two quick permissions. Both are optional and can be changed later in Profile.',
                        style: AppText.sans(13, weight: FontWeight.w500, color: _ink.withValues(alpha: 0.72), height: 1.45),
                      ),
                      const SizedBox(height: 16),
                      const _PermissionRow(
                        title: 'Notifications',
                        subtitle: 'Trending picks and download progress. Android will ask for its permission next.',
                      ),
                      const SizedBox(height: 12),
                      Container(height: 1, color: _ink.withValues(alpha: 0.12)),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Auto-update installed apps', style: AppText.sans(14.5, weight: FontWeight.w800, color: _ink)),
                                const SizedBox(height: 2),
                                Text(
                                  'Verified new releases download and install automatically.',
                                  style: AppText.sans(12, weight: FontWeight.w500, color: _ink.withValues(alpha: 0.64), height: 1.35),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 12),
                          _SketchSwitch(
                            key: const ValueKey('onboarding-auto-update-switch'),
                            value: autoUpdate,
                            onChanged: (value) => setSheetState(() => autoUpdate = value),
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      Row(
                        children: [
                          Expanded(
                            child: _PillButton(
                              label: 'Not now',
                              outline: true,
                              height: 48,
                              onPressed: () => Navigator.of(sheetContext).pop(false),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: _PillButton(
                              label: 'Allow & continue',
                              height: 48,
                              onPressed: () => Navigator.of(sheetContext).pop(true),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
    if (choice == null || !mounted) return;
    if (choice == true) {
      if (autoUpdate) {
        await _requestInstallAccessAndWait();
        if (!mounted) return;
        await AppServices.instance.autoUpdates.setEnabled(true);
      }
      await AppServices.instance.systemNotifications.ensurePermission();
    }
    if (!mounted) return;
    await _finishAndEnter();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _pageBackground,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(32),
                  boxShadow: const [
                    BoxShadow(color: Color(0x1F141414), blurRadius: 34, offset: Offset(0, 18)),
                  ],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(32),
                  child: PageView.builder(
                    controller: _controller,
                    itemCount: _slides.length,
                    onPageChanged: (index) {
                      AppHaptics.select();
                      if (!AppMotion.reduced(context)) _float.forward(from: 0);
                      setState(() => _page = index);
                    },
                    itemBuilder: (context, index) => _SlidePage(
                      slide: _slides[index],
                      index: index,
                      controller: _controller,
                      float: _float,
                      isLast: index == _slides.length - 1,
                      finishing: _finishing,
                      onNext: _next,
                      onSkip: _finishAndEnter,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Slide {
  const _Slide({
    required this.scene,
    required this.title,
    required this.body,
    required this.color,
    required this.buttonLabel,
  });

  final OnboardingScene scene;
  final String title;
  final String body;
  final Color color;
  final String buttonLabel;
}

class _SlidePage extends StatelessWidget {
  const _SlidePage({
    required this.slide,
    required this.index,
    required this.controller,
    required this.float,
    required this.isLast,
    required this.finishing,
    required this.onNext,
    required this.onSkip,
  });

  final _Slide slide;
  final int index;
  final PageController controller;
  final AnimationController float;
  final bool isLast;
  final bool finishing;
  final VoidCallback onNext;
  final VoidCallback onSkip;

  static const double _progressHeight = 3.5;

  double _measure(String text, TextStyle style, TextScaler scaler, double maxWidth, TextDirection direction) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: direction,
      textScaler: scaler,
    )..layout(maxWidth: maxWidth);
    final height = painter.height;
    painter.dispose();
    return height;
  }

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: slide.color,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;
          final height = constraints.hasBoundedHeight ? constraints.maxHeight : 620.0;
          return AnimatedBuilder(
            animation: Listenable.merge([controller, float]),
            builder: (context, _) {
              final pageValue = controller.hasClients ? (controller.page ?? index.toDouble()) : index.toDouble();
              final delta = (pageValue - index).clamp(-1.0, 1.0);
              final visibility = (1 - delta.abs()).clamp(0.0, 1.0);
              return _buildCard(context, width, height, delta, visibility);
            },
          );
        },
      ),
    );
  }

  Widget _buildCard(BuildContext context, double width, double height, double delta, double visibility) {
    final reduced = AppMotion.reduced(context);
    final scaler = MediaQuery.textScalerOf(context);
    final direction = Directionality.of(context);
    final textScale = scaler.scale(1.0);
    final compact = width < 340 || height < 640;

    final hPad = compact ? 20.0 : 28.0;
    final topPad = compact ? 16.0 : 24.0;
    final bottomPad = compact ? 16.0 : 22.0;
    final contentWidth = math.max(100.0, width - hPad * 2);

    final headingBase = ((width * 0.17).clamp(34.0, 60.0) / math.max(1.0, textScale * 0.74)).clamp(26.0, 60.0);
    final headingStyle = AppText.sans(
      headingBase,
      weight: FontWeight.w800,
      color: _ink,
      height: 0.93,
      letterSpacing: -headingBase * 0.045,
    );
    final bodyBase = ((width * 0.047).clamp(13.5, 16.5) / math.max(1.0, textScale * 0.84)).clamp(11.0, 17.0);
    final bodyStyle = AppText.sans(
      bodyBase,
      weight: FontWeight.w500,
      color: _ink.withValues(alpha: 0.86),
      height: 1.42,
      letterSpacing: -0.05,
    );
    final boldStyle = bodyStyle.copyWith(
      fontWeight: FontWeight.w800,
      color: _ink,
      fontVariations: const [FontVariation('wght', 800)],
    );

    final titleHeight = _measure(slide.title, headingStyle, scaler, contentWidth, direction);
    final bodyHeight = _measure(slide.body.replaceAll('**', ''), bodyStyle, scaler, contentWidth, direction) + 4;
    final buttonHeight = compact ? 46.0 : 52.0;

    final gapProgress = compact ? 14.0 : 22.0;
    final gapTitle = compact ? 8.0 : 14.0;
    final gapBodyBottom = compact ? 12.0 : 18.0;
    final fixedHeight = topPad +
        bottomPad +
        _progressHeight +
        gapProgress +
        titleHeight +
        gapTitle * 2 +
        bodyHeight +
        gapBodyBottom +
        buttonHeight;
    final minIllustration = compact ? 54.0 : 90.0;
    final illustrationRoom = height - fixedHeight;
    final scrollable = illustrationRoom < minIllustration;

    final eased = Curves.easeOutCubic.transform(visibility);
    final settle = reduced ? 0.0 : math.sin(float.value * math.pi);
    final wave = reduced ? 0.0 : math.sin(float.value * math.pi * 2);
    final drift = settle * -6.0;

    Widget reveal(Widget child, {double dx = 16, double dy = 18, double scaleFrom = 0.96}) {
      return Opacity(
        opacity: eased,
        child: Transform.translate(
          offset: Offset(delta * dx, (1 - eased) * dy + delta * dy * 0.35),
          child: Transform.scale(
            scale: scaleFrom + (1 - scaleFrom) * eased,
            alignment: Alignment.centerLeft,
            child: child,
          ),
        ),
      );
    }

    final progress = Row(
      children: [
        for (var i = 0; i < 3; i++) ...[
          if (i > 0) const SizedBox(width: 7),
          Expanded(
            child: AnimatedContainer(
              duration: reduced ? Duration.zero : const Duration(milliseconds: 320),
              curve: Curves.easeOutCubic,
              height: i == index ? 4 : 2.5,
              decoration: BoxDecoration(
                color: i == index ? _ink : _ink.withValues(alpha: 0.20),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        ],
      ],
    );

    final title = reveal(
      Text(slide.title, style: headingStyle, maxLines: 2),
      dx: 18,
      dy: 26,
      scaleFrom: 0.93,
    );

    final illustration = Opacity(
      opacity: eased,
      child: Transform.translate(
        offset: Offset(delta * 28, (1 - eased) * 20 + drift),
        child: Transform.rotate(
          angle: delta * 0.05 + wave * 0.014 * (index.isEven ? 1 : -1),
          child: Transform.scale(
            scale: 0.86 + 0.14 * eased,
            child: OnboardingIllustration(scene: slide.scene),
          ),
        ),
      ),
    );

    final body = reveal(
      _RichBody(text: slide.body, style: bodyStyle, boldStyle: boldStyle),
      dx: 14,
      dy: 18,
      scaleFrom: 0.98,
    );

    final bottom = reveal(
      Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          _PillButton(
            label: slide.buttonLabel,
            height: buttonHeight,
            onPressed: finishing ? null : onNext,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Align(
              alignment: Alignment.centerLeft,
              child: _SkipLink(
                title: isLast ? 'Not now' : 'Skip',
                subtitle: isLast ? 'finish setup' : 'for now',
                onTap: finishing ? null : onSkip,
              ),
            ),
          ),
        ],
      ),
      dx: 10,
      dy: 14,
      scaleFrom: 0.98,
    );

    if (scrollable) {
      return SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(hPad, topPad, hPad, bottomPad),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            progress,
            SizedBox(height: gapProgress),
            title,
            SizedBox(height: gapTitle),
            SizedBox(
              height: minIllustration,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 240),
                  child: illustration,
                ),
              ),
            ),
            SizedBox(height: gapTitle),
            body,
            SizedBox(height: gapBodyBottom),
            bottom,
          ],
        ),
      );
    }

    return Padding(
      padding: EdgeInsets.fromLTRB(hPad, topPad, hPad, bottomPad),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          progress,
          SizedBox(height: gapProgress),
          title,
          SizedBox(height: gapTitle),
          Expanded(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 290, maxWidth: 360),
                child: AspectRatio(aspectRatio: 300 / 250, child: illustration),
              ),
            ),
          ),
          SizedBox(height: gapTitle),
          body,
          SizedBox(height: gapBodyBottom),
          bottom,
        ],
      ),
    );
  }
}

class _RichBody extends StatelessWidget {
  const _RichBody({required this.text, required this.style, required this.boldStyle});

  final String text;
  final TextStyle style;
  final TextStyle boldStyle;

  @override
  Widget build(BuildContext context) {
    final spans = <TextSpan>[];
    final parts = text.split('**');
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].isEmpty) continue;
      spans.add(TextSpan(text: parts[i], style: i.isOdd ? boldStyle : style));
    }
    return Text.rich(TextSpan(children: spans), textAlign: TextAlign.start);
  }
}

class _PillButton extends StatelessWidget {
  const _PillButton({
    required this.label,
    this.onPressed,
    this.height = 50,
    this.outline = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final double height;
  final bool outline;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null;
    return Semantics(
      button: true,
      enabled: enabled,
      child: Pressable(
        onTap: onPressed,
        haptic: HapticLevel.medium,
        child: Opacity(
          opacity: enabled ? 1 : 0.5,
          child: Container(
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: 26),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: outline ? Colors.transparent : _ink,
              borderRadius: BorderRadius.circular(height / 2),
              border: outline ? Border.all(color: _ink, width: 1.6) : null,
            ),
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.sans(
                height < 50 ? 13 : 13.5,
                weight: FontWeight.w800,
                color: outline ? _ink : _sheetPaper,
                letterSpacing: -0.1,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SkipLink extends StatelessWidget {
  const _SkipLink({required this.title, required this.subtitle, this.onTap});

  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return MergeSemantics(
      child: Semantics(
        button: true,
        enabled: onTap != null,
        child: Pressable(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.sans(12.5, weight: FontWeight.w800, color: _ink)),
                Text(
                  subtitle,
                  style: AppText.sans(11.5, weight: FontWeight.w500, color: _ink.withValues(alpha: 0.55), height: 1.2),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PermissionRow extends StatelessWidget {
  const _PermissionRow({required this.title, required this.subtitle});

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 44,
          height: 44,
          child: CustomPaint(painter: _CheckBadgePainter()),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: AppText.sans(14.5, weight: FontWeight.w800, color: _ink)),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: AppText.sans(12, weight: FontWeight.w500, color: _ink.withValues(alpha: 0.64), height: 1.35),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A small hand-drawn check badge for the notification permission row.
class _CheckBadgePainter extends CustomPainter {
  const _CheckBadgePainter();

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = math.min(size.width, size.height) / 2 - 2.5;
    final circle = Paint()
      ..style = PaintingStyle.fill
      ..color = const Color(0xFFE9F2C6);
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..color = _ink;
    canvas.drawCircle(center, radius, circle);
    canvas.drawCircle(center, radius, stroke);
    final check = Path()
      ..moveTo(center.dx - radius * 0.42, center.dy + radius * 0.02)
      ..lineTo(center.dx - radius * 0.08, center.dy + radius * 0.34)
      ..lineTo(center.dx + radius * 0.46, center.dy - radius * 0.34);
    canvas.drawPath(check, stroke..strokeWidth = 3);
  }

  @override
  bool shouldRepaint(covariant _CheckBadgePainter oldDelegate) => false;
}

class _SketchSwitch extends StatelessWidget {
  const _SketchSwitch({super.key, required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final reduced = AppMotion.reduced(context);
    final duration = reduced ? Duration.zero : const Duration(milliseconds: 240);
    return Semantics(
      toggled: value,
      button: true,
      label: 'Auto-update installed apps',
      child: Pressable(
        onTap: () => onChanged(!value),
        haptic: HapticLevel.selection,
        child: AnimatedContainer(
          duration: duration,
          curve: Curves.easeOutCubic,
          width: 58,
          height: 34,
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: value ? _ink : _ink.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(17),
            border: Border.all(color: _ink, width: 2),
          ),
          child: AnimatedAlign(
            duration: duration,
            curve: Curves.easeOutCubic,
            alignment: value ? Alignment.centerRight : Alignment.centerLeft,
            child: Container(
              width: 22,
              height: 22,
              decoration: BoxDecoration(
                color: value ? _sheetPaper : _ink,
                shape: BoxShape.circle,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
