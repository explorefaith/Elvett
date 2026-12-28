import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_scroll.dart';
import 'glass_panel.dart';
import 'liquid_glass.dart';

class GlassSheet extends StatelessWidget {
  const GlassSheet({
    super.key,
    required this.child,
    this.maxHeight = 0.65,
    this.minHeight,
    this.expand = false,
    this.isScrollControlled = true,
  });

  final Widget child;
  final double maxHeight;
  final double? minHeight;
  final bool expand;
  final bool isScrollControlled;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final max = expand ? double.infinity : media.size.height * maxHeight;
    final min = minHeight ?? media.size.height * 0.35;

    return GestureDetector(
      onTap: () {},
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOutCubic,
        color: AppColors.surface.withValues(alpha: 0.86),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            physics: appScrollPhysics,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: max,
                minHeight: min,
              ),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                child: GlassPanel(tone: LiquidGlassTone.strong, radius: 26, child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
