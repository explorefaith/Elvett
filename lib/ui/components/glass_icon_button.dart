import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import 'liquid_glass.dart';
import 'pressable.dart';

class GlassIconButton extends StatelessWidget {
  const GlassIconButton({
    super.key,
    required this.icon,
    this.onPressed,
    this.size = 46,
    this.badge,
    this.tooltip,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final double size;
  final int? badge;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final button = Semantics(
      button: true,
      enabled: onPressed != null,
      label: tooltip,
      child: Pressable(
        onTap: onPressed,
        haptic: HapticLevel.light,
        child: LiquidGlass(
          width: size,
          height: size,
          radius: size / 2,
          tone: LiquidGlassTone.light,
          padding: EdgeInsets.zero,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Center(child: Icon(icon, size: size * 0.44, color: AppColors.textPrimary)),
              if (badge != null && badge! > 0)
                PositionedDirectional(
                  top: size * 0.12,
                  end: size * 0.12,
                  child: Container(
                    constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                    padding: const EdgeInsets.symmetric(horizontal: 3),
                    decoration: const BoxDecoration(color: AppColors.danger, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Text('$badge', style: AppText.caption(9, color: AppColors.white)),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    if (tooltip == null) return button;
    return Tooltip(message: tooltip!, child: button);
  }
}
