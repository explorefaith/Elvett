import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/responsive.dart';

class AppIcon extends StatelessWidget {
  const AppIcon({
    super.key,
    required this.url,
    required this.name,
    this.size = 58,
    this.radiusRatio = 0.235,
    this.heroTag,
  });

  final String url;
  final String name;
  final double size;
  final double radiusRatio;
  final String? heroTag;

  @override
  Widget build(BuildContext context) {
    final innerSize = size * 0.84;
    final outerRadius = size * radiusRatio;
    final innerRadius = outerRadius * 0.74;
    final cacheWidth = decodeWidth(context, innerSize, max: 512);
    final image = ClipRRect(
      borderRadius: BorderRadius.circular(innerRadius),
      child: SizedBox(
        width: innerSize,
        height: innerSize,
        child: url.isEmpty
            ? _Fallback(name: name, size: innerSize)
            : CachedNetworkImage(
                imageUrl: url,
                width: innerSize,
                height: innerSize,
                fit: BoxFit.cover,
                filterQuality: FilterQuality.medium,
                memCacheWidth: cacheWidth,
                memCacheHeight: cacheWidth,
                fadeInDuration: const Duration(milliseconds: 220),
                fadeInCurve: Curves.easeOut,
                errorWidget: (_, _, _) => _Fallback(name: name, size: innerSize),
                placeholder: (_, _) => _Fallback(name: name, size: innerSize),
              ),
      ),
    );
    final child = ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: AppColors.surface.withValues(alpha: 0.92),
          borderRadius: BorderRadius.circular(outerRadius),
          border: Border.all(color: AppColors.glassRim.withValues(alpha: 0.95), width: 1),
          boxShadow: [
            BoxShadow(
              color: AppColors.shadowMedium,
              blurRadius: size * 0.18,
              offset: Offset(0, size * 0.07),
              spreadRadius: -size * 0.03,
            ),
            const BoxShadow(color: AppColors.shadowSoft, blurRadius: 2, offset: Offset(0, 1)),
          ],
        ),
        alignment: Alignment.center,
        child: image,
      ),
    );
    if (heroTag == null) return child;
    return Hero(tag: heroTag!, child: child);
  }
}

class _Fallback extends StatelessWidget {
  const _Fallback({required this.name, required this.size});
  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final letter = name.trim().isEmpty ? 'E' : name.trim()[0].toUpperCase();
    return Container(
      width: size,
      height: size,
      color: AppColors.glassTint,
      alignment: Alignment.center,
      child: Text(letter, style: AppText.serif(size * 0.48, weight: FontWeight.w600, color: AppColors.brand)),
    );
  }
}
