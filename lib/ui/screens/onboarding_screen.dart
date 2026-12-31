import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import '../../core/utils/responsive.dart';
import '../../ui/components/ambient_backdrop.dart';
import '../../ui/components/meowpack_mark.dart';
import '../../ui/components/onboarding_illustration.dart';
import '../../ui/components/pressable.dart';
import 'shell_screen.dart';

/// First-run walkthrough: three bare slides on the page (no cards) with a
/// single circular next button whose ring fills as the pages advance.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _page = 0;
  bool _finishing = false;

  static const _slides = [
    _Slide(
      scene: OnboardingScene.picks,
      title: 'Quiet, thoughtful picks',
      body: 'MeowPack surfaces published Android apps and games without noisy ads or fake rankings.',
    ),
    _Slide(
      scene: OnboardingScene.verified,
      title: 'Verified releases',
      body: 'Downloads come from trusted GitHub release assets and are checked against a SHA-256 checksum before install.',
    ),
    _Slide(
      scene: OnboardingScene.keep,
      title: 'Yours to keep',
      body: 'Save apps, follow your download queue and manage installs right from your phone.',
    ),
  ];

  static const double _textWidth = 330;
  static final TextStyle _titleStyle = AppText.serif(26, weight: FontWeight.w500);
  static final TextStyle _bodyStyle = AppText.sans(14, color: AppColors.textSecondary, height: 1.5);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    if (_finishing) return;
    setState(() => _finishing = true);
    await AppServices.instance.preferences.completeOnboarding();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MeowPackPageRoute(builder: (_) => const ShellScreen()),
    );
  }

  void _next() {
    if (_page >= _slides.length - 1) {
      _finish();
    } else {
      _controller.nextPage(duration: AppMotion.normal, curve: AppMotion.ease);
    }
  }

  /// Height the title and body take at the current text scale, so the
  /// illustration can claim exactly the room that is left.
  double _measure(String text, TextStyle style, TextScaler textScaler, double maxWidth, TextDirection direction) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: direction,
      textScaler: textScaler,
    )..layout(maxWidth: maxWidth);
    final height = painter.height;
    painter.dispose();
    return height;
  }

  Widget _buildSlide(BuildContext context, BoxConstraints constraints, _Slide slide) {
    // The page view always bounds its pages; the fallback only guards a
    // future unbounded parent.
    final viewportHeight = constraints.hasBoundedHeight ? constraints.maxHeight : 520.0;
    final textScaler = MediaQuery.textScalerOf(context);
    final direction = Directionality.of(context);
    final textWidth = math.min(constraints.maxWidth, _textWidth);
    final textHeight = _measure(slide.title, _titleStyle, textScaler, textWidth, direction) +
        AppSpacing.sm +
        _measure(slide.body, _bodyStyle, textScaler, textWidth, direction);
    final room = viewportHeight - textHeight - AppSpacing.lg;
    final sceneHeight = math.min(
      OnboardingIllustration.maxHeight,
      math.max(OnboardingIllustration.minHeight, room),
    );

    return SingleChildScrollView(
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: viewportHeight),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              OnboardingIllustration(scene: slide.scene, height: sceneHeight, maxWidth: constraints.maxWidth),
              const SizedBox(height: AppSpacing.lg),
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: textWidth),
                child: Text(slide.title, textAlign: TextAlign.center, style: _titleStyle),
              ),
              const SizedBox(height: AppSpacing.sm),
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: textWidth),
                child: Text(slide.body, textAlign: TextAlign.center, style: _bodyStyle),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final side = contentGutter(context);
    final last = _page >= _slides.length - 1;
    return Scaffold(
      body: AmbientBackdrop(
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Padding(
                padding: EdgeInsets.fromLTRB(side, AppSpacing.xs, side, AppSpacing.sm),
                child: Column(
                  children: [
                    _Header(skipVisible: !last, onSkip: _finishing ? null : _finish),
                    Expanded(
                      child: PageView.builder(
                        controller: _controller,
                        itemCount: _slides.length,
                        onPageChanged: (index) {
                          AppHaptics.select();
                          setState(() => _page = index);
                        },
                        itemBuilder: (context, index) => LayoutBuilder(
                          builder: (context, constraints) => _buildSlide(context, constraints, _slides[index]),
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    _NextButton(page: _page, count: _slides.length, onPressed: _finishing ? null : _next),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The mascot centred above the slides, with a quiet text Skip on the
/// trailing edge. The Skip hides on the last page, where the next button
/// finishes the flow anyway.
class _Header extends StatelessWidget {
  const _Header({required this.skipVisible, this.onSkip});

  final bool skipVisible;
  final VoidCallback? onSkip;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 56,
      child: Stack(
        alignment: Alignment.center,
        children: [
          const MeowPackMark(size: 44),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: AnimatedOpacity(
              opacity: skipVisible ? 1 : 0,
              duration: AppMotion.reduced(context) ? Duration.zero : AppMotion.fast,
              child: IgnorePointer(
                ignoring: !skipVisible,
                child: ExcludeSemantics(
                  excluding: !skipVisible,
                  child: MergeSemantics(
                    child: Pressable(
                      onTap: onSkip,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.md),
                        child: Text('Skip', style: AppText.sans(14, weight: FontWeight.w600, color: AppColors.textSecondary)),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A 58px ink disc inside a thin ring. The ring is the page indicator: it
/// fills by one segment per slide and closes on the last one.
class _NextButton extends StatelessWidget {
  const _NextButton({required this.page, required this.count, this.onPressed});

  final int page;
  final int count;
  final VoidCallback? onPressed;

  static const double _size = 80;
  static const double _disc = 58;
  static const double _ringRadius = 36;

  @override
  Widget build(BuildContext context) {
    final last = page >= count - 1;
    final reduced = AppMotion.reduced(context);
    return MergeSemantics(
      child: Semantics(
        label: last ? 'Get started' : 'Next',
        button: true,
        enabled: onPressed != null,
        child: AnimatedOpacity(
          opacity: onPressed == null ? 0.55 : 1,
          duration: reduced ? Duration.zero : AppMotion.fast,
          child: Pressable(
            onTap: onPressed,
            haptic: HapticLevel.medium,
            child: SizedBox(
              width: _size,
              height: _size,
              child: TweenAnimationBuilder<double>(
                tween: Tween<double>(end: (page + 1) / count),
                duration: reduced ? Duration.zero : AppMotion.normal,
                curve: AppMotion.ease,
                builder: (context, progress, child) => CustomPaint(
                  painter: _RingPainter(progress: progress),
                  child: child,
                ),
                child: Center(
                  child: Container(
                    width: _disc,
                    height: _disc,
                    decoration: const BoxDecoration(color: AppColors.ink, shape: BoxShape.circle),
                    child: Center(
                      child: AnimatedSwitcher(
                        duration: reduced ? Duration.zero : AppMotion.fast,
                        child: Icon(
                          last ? Icons.check_rounded : Icons.chevron_right_rounded,
                          key: ValueKey(last),
                          size: 30,
                          color: AppColors.white,
                        ),
                      ),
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

class _RingPainter extends CustomPainter {
  const _RingPainter({required this.progress});

  /// Share of the ring that is filled, 0..1.
  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = _NextButton._ringRadius;
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = AppColors.starEmpty,
    );
    final sweep = 2 * math.pi * progress.clamp(0.0, 1.0);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..color = AppColors.ink;
    if (sweep >= 2 * math.pi) {
      canvas.drawCircle(center, radius, paint);
    } else if (sweep > 0) {
      canvas.drawArc(Rect.fromCircle(center: center, radius: radius), -math.pi / 2, sweep, false, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter oldDelegate) => oldDelegate.progress != progress;
}

class _Slide {
  const _Slide({required this.scene, required this.title, required this.body});
  final OnboardingScene scene;
  final String title;
  final String body;
}
