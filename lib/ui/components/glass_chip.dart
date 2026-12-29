import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import 'pressable.dart';

/// Filter or choice chip with an unambiguous selected state.
///
/// Unselected chips read as quiet outlined pills; the selected chip fills with
/// ink so the active choice is obvious even on bright screens.
class GlassChip extends StatelessWidget {
  const GlassChip({
    super.key,
    required this.label,
    this.selected = false,
    this.onTap,
    this.icon,
    this.color,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;

  /// Optional fill override for the selected state (defaults to ink).
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final reduced = AppMotion.reduced(context);
    final active = selected;
    final background = active ? (color ?? AppColors.ink) : AppColors.surface;
    final foreground = active ? AppColors.white : AppColors.textPrimary;
    final radius = BorderRadius.circular(999);
    return Pressable(
      onTap: onTap,
      haptic: HapticLevel.selection,
      scaleDown: 0.96,
      child: Semantics(
        button: true,
        selected: active,
        child: AnimatedContainer(
          duration: reduced ? Duration.zero : AppMotion.fast,
          curve: AppMotion.ease,
          constraints: const BoxConstraints(minHeight: 42),
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
          decoration: BoxDecoration(
            color: background,
            borderRadius: radius,
            border: Border.all(color: active ? background : AppColors.border, width: 1),
            boxShadow: active
                ? const [
                    BoxShadow(color: AppColors.shadowMedium, blurRadius: 10, offset: Offset(0, 3), spreadRadius: -2),
                  ]
                : const [
                    BoxShadow(color: AppColors.shadowSoft, blurRadius: 4, offset: Offset(0, 1)),
                  ],
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 15, color: active ? foreground : AppColors.textSecondary),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: AppText.sans(
                  12.5,
                  weight: active ? FontWeight.w700 : FontWeight.w600,
                  color: foreground,
                  height: 1.25,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
