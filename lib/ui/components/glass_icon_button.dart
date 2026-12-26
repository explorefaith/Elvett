import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import 'pressable.dart';

class GlassIconButton extends StatelessWidget {
  const GlassIconButton({
    super.key,
    required this.icon,
    this.onPressed,
    this.size = 46,
    this.badge,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final double size;
  final int? badge;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onPressed,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: AppColors.glassFill,
          borderRadius: BorderRadius.circular(size * 0.35),
          border: Border.all(color: AppColors.glassRim, width: 1),
          boxShadow: const [
            BoxShadow(color: AppColors.shadow, blurRadius: 12, offset: Offset(0, 4)),
          ],
        ),
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Center(child: Icon(icon, size: 20, color: AppColors.ink)),
            if (badge != null && badge! > 0)
              Positioned(
                top: 6,
                right: 6,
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
    );
  }
}
