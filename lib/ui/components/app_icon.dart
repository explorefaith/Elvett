import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/responsive.dart';
import 'liquid_glass.dart';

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
    final cacheWidth = decodeWidth(context, innerSize, max: 512);
    final image = ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.2),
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
                memCacheWidth: cacheWidth,
                memCacheHeight: cacheWidth,
                fadeInDuration: const Duration(milliseconds: 140),
                errorWidget: (_, _, _) => _Fallback(name: name, size: innerSize),
                placeholder: (_, _) => _Fallback(name: name, size: innerSize),
              ),
      ),
    );
    final child = LiquidGlass(
      width: size,
      height: size,
      radius: size * 0.3,
      tone: LiquidGlassTone.light,
      elevated: false,
      child: Center(child: image),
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
      child: Text(letter, style: AppText.serif(size * 0.48, weight: FontWeight.w600, color: AppColors.bronze)),
    );
  }
}
