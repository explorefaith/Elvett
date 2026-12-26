import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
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
    this.gradient,
  });

  final String text;
  final VoidCallback? onPressed;
  final Widget? icon;
  final bool iconOnly;
  final double width;
  final double height;
  final GlassButtonStyle style;
  final Gradient? gradient;

  @override
  Widget build(BuildContext context) {
    final palette = _styleFor(style);
    final foreground = style == GlassButtonStyle.primary || style == GlassButtonStyle.danger
        ? AppColors.white
        : AppColors.ink;

    return Opacity(
      opacity: onPressed == null ? 0.55 : 1,
      child: Pressable(
        onTap: onPressed,
        child: Container(
          width: width,
          height: height,
          decoration: BoxDecoration(
            color: gradient == null ? palette.color : null,
            gradient: gradient,
            borderRadius: BorderRadius.circular(14),
            border: palette.border,
            boxShadow: palette.shadow,
          ),
          child: Center(
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  IconTheme(
                    data: IconThemeData(color: foreground, size: 18),
                    child: icon!,
                  ),
                  if (text.isNotEmpty) const SizedBox(width: 8),
                ],
                if (text.isNotEmpty)
                  Text(
                    text,
                    style: AppText.sans(14, weight: FontWeight.w700, color: foreground),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  _ButtonPalette _styleFor(GlassButtonStyle style) {
    switch (style) {
      case GlassButtonStyle.primary:
        return _ButtonPalette(
          color: AppColors.ink,
          border: Border.all(color: AppColors.ink, width: 1),
          shadow: const [
            BoxShadow(color: AppColors.shadowStrong, blurRadius: 12, offset: Offset(0, 4)),
          ],
        );
      case GlassButtonStyle.secondary:
        return _ButtonPalette(
          color: AppColors.cream,
          border: Border.all(color: AppColors.line, width: 1),
          shadow: const [],
        );
      case GlassButtonStyle.glass:
        return _ButtonPalette(
          color: AppColors.glassFill,
          border: Border.all(color: AppColors.glassRim, width: 1),
          shadow: const [
            BoxShadow(color: AppColors.shadow, blurRadius: 12, offset: Offset(0, 5)),
          ],
        );
      case GlassButtonStyle.danger:
        return _ButtonPalette(
          color: AppColors.danger,
          border: Border.all(color: AppColors.danger, width: 1),
          shadow: const [],
        );
    }
  }
}

class _ButtonPalette {
  const _ButtonPalette({required this.color, required this.border, required this.shadow});
  final Color color;
  final Border border;
  final List<BoxShadow> shadow;
}

enum GlassButtonStyle { primary, secondary, glass, danger }
