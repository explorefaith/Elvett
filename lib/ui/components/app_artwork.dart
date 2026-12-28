import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/responsive.dart';
import '../../data/models/models.dart';
import 'app_icon.dart';

/// Background artwork for the hero areas of a listing.
///
/// The feature graphic (including GitHub's repository preview) is shown whole:
/// it is decoded at the display width and fitted inside the area, never
/// cropped. Listings without a graphic get their own icon set large and soft
/// over a warm wash instead.
class AppArtwork extends StatelessWidget {
  const AppArtwork({super.key, required this.app, this.iconScale = 0.62});

  final Application app;
  final double iconScale;

  @override
  Widget build(BuildContext context) {
    if (!app.hasArtwork) {
      return ExcludeSemantics(child: _Wash(app: app, iconScale: iconScale));
    }
    return ExcludeSemantics(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth.isFinite ? constraints.maxWidth : MediaQuery.sizeOf(context).width;
          return Stack(
          fit: StackFit.expand,
          children: [
            const _WashBackground(),
            CachedNetworkImage(
              imageUrl: app.featureGraphicUrl!.trim(),
              fit: BoxFit.contain,
              alignment: Alignment.center,
              memCacheWidth: decodeWidth(context, width),
              fadeInDuration: const Duration(milliseconds: 240),
              fadeInCurve: Curves.easeOut,
              placeholder: (_, _) => const SizedBox.shrink(),
              errorWidget: (_, _, _) => _Wash(app: app, iconScale: iconScale),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _WashBackground extends StatelessWidget {
  const _WashBackground();

  @override
  Widget build(BuildContext context) {
    return const DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.centerRight,
          colors: [AppColors.glassTint, AppColors.surface, AppColors.surface],
          stops: [0, 0.55, 1],
        ),
      ),
    );
  }
}

class _Wash extends StatelessWidget {
  const _Wash({required this.app, required this.iconScale});

  final Application app;
  final double iconScale;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth.isFinite ? constraints.maxWidth : 300.0;
        final height = constraints.maxHeight.isFinite ? constraints.maxHeight : 200.0;
        final size = (width * iconScale).clamp(96.0, height * 1.15);
        return Stack(
          fit: StackFit.expand,
          clipBehavior: Clip.hardEdge,
          children: [
            const _WashBackground(),
            Positioned(
              left: -size * 0.45,
              bottom: -size * 0.55,
              child: Container(
                width: size,
                height: size,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppColors.textPrimary.withValues(alpha: 0.04),
                ),
              ),
            ),
            Positioned(
              right: -size * 0.16,
              top: -size * 0.22,
              child: Transform.rotate(
                angle: -0.12,
                child: AppIcon(url: app.displayIcon, name: app.name, size: size, radiusRatio: 0.235),
              ),
            ),
          ],
        );
      },
    );
  }
}
