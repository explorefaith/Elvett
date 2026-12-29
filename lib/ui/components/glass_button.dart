import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import 'liquid_glass.dart';
import 'pressable.dart';

class GlassButton extends StatelessWidget {
  const GlassButton({
    super.key,
    required this.text,
    this.onPressed,
    this.icon,
    this.iconOnly = false,
    this.width = double.infinity,
    this.height = 52,
    this.style = GlassButtonStyle.primary,
  });

  final String text;
  final VoidCallback? onPressed;
  final Widget? icon;
  final bool iconOnly;
  final double width;
  final double height;
  final GlassButtonStyle style;

  @override
  Widget build(BuildContext context) {
    final primary = style == GlassButtonStyle.primary;
    final foreground = style == GlassButtonStyle.danger
        ? AppColors.danger
        : primary
            ? AppColors.white
            : AppColors.textPrimary;

    final content = Center(
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            if (icon != null) ...[
              IconTheme(
                data: IconThemeData(color: foreground, size: 18),
                child: icon!,
              ),
              if (text.isNotEmpty) const SizedBox(width: AppSpacing.xs),
            ],
            if (text.isNotEmpty)
              Text(
                text,
                maxLines: 1,
                style: AppText.sans(14, weight: FontWeight.w700, color: foreground),
              ),
          ],
        ),
      ),
    );

    final surface = primary
        ? Container(
            width: width,
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            decoration: BoxDecoration(
              color: AppColors.ink,
              borderRadius: BorderRadius.circular(height / 2),
              boxShadow: const [
                BoxShadow(color: Color(0x1F141414), blurRadius: 14, offset: Offset(0, 6), spreadRadius: -4),
              ],
            ),
            child: content,
          )
        : LiquidGlass(
            width: width,
            height: height,
            radius: height / 2,
            tone: LiquidGlassTone.light,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: content,
          );

    return Semantics(
      button: true,
      enabled: onPressed != null,
      label: iconOnly && text.isEmpty ? 'Button' : null,
      child: Opacity(
        opacity: onPressed == null ? 0.55 : 1,
        child: Pressable(
          onTap: onPressed,
          haptic: primary ? HapticLevel.medium : HapticLevel.light,
          child: surface,
        ),
      ),
    );
  }
}

enum GlassButtonStyle { primary, secondary, glass, danger }
