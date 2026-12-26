import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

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
    final radius = size * radiusRatio;
    final child = ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: url.isEmpty
          ? _Fallback(name: name, size: size)
          : CachedNetworkImage(
              imageUrl: url,
              width: size,
              height: size,
              fit: BoxFit.cover,
              fadeInDuration: const Duration(milliseconds: 180),
              errorWidget: (_, __, ___) => _Fallback(name: name, size: size),
              placeholder: (_, __) => _Fallback(name: name, size: size),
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
      color: AppColors.bronzeSoft,
      alignment: Alignment.center,
      child: Text(letter, style: AppText.serif(size * 0.48, weight: FontWeight.w600, color: AppColors.bronze)),
    );
  }
}
