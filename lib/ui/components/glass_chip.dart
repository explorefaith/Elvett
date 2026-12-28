import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import 'liquid_glass.dart';
import 'pressable.dart';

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
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final foreground = selected && color != null ? color! : AppColors.textPrimary;
    final tone = selected ? LiquidGlassTone.strong : LiquidGlassTone.light;
    return Pressable(
      onTap: onTap,
      haptic: HapticLevel.selection,
      scaleDown: 0.96,
      child: LiquidGlass(
        radius: 20,
        tone: tone,
        elevated: selected,
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 14, color: foreground),
              const SizedBox(width: 4),
            ],
            Text(
              label,
              style: AppText.caption(11, color: foreground).copyWith(fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}
