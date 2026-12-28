import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/responsive.dart';
import 'elvett_mark.dart';

/// Top safe inset used by pinned page headers.
double stickyHeaderTop(BuildContext context) => MediaQuery.paddingOf(context).top;

/// White header surface that eases in a soft shadow once content slides
/// underneath it.
class StickyHeaderSurface extends StatelessWidget {
  const StickyHeaderSurface({super.key, required this.child, this.elevated = false});

  final Widget child;
  final bool elevated;

  static const _shadow = [
    BoxShadow(color: AppColors.stickyShadow, blurRadius: 18, offset: Offset(0, 6), spreadRadius: -8),
  ];

  @override
  Widget build(BuildContext context) {
    final reduced = AppMotion.reduced(context);
    return AnimatedContainer(
      duration: reduced ? Duration.zero : const Duration(milliseconds: 180),
      curve: AppMotion.ease,
      decoration: BoxDecoration(
        color: AppColors.surface,
        boxShadow: elevated ? _shadow : const <BoxShadow>[],
      ),
      child: child,
    );
  }
}

/// A pinned sliver header that collapses from [expandedExtent] down to
/// [collapsedExtent]. The [builder] receives the collapse progress (0 at the
/// top of the page, 1 once fully compact) so the header can drive a smooth,
/// scroll-linked sticky transition.
class StickyCollapsingHeaderDelegate extends SliverPersistentHeaderDelegate {
  const StickyCollapsingHeaderDelegate({
    required this.expandedExtent,
    required this.collapsedExtent,
    required this.builder,
  });

  final double expandedExtent;
  final double collapsedExtent;
  final Widget Function(BuildContext context, double collapse, bool overlapsContent) builder;

  @override
  double get minExtent => collapsedExtent;

  @override
  double get maxExtent => expandedExtent;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final range = maxExtent - minExtent;
    final collapse = range <= 0 ? 0.0 : (shrinkOffset / range).clamp(0.0, 1.0);
    return StickyHeaderSurface(
      elevated: overlapsContent || collapse > 0.98,
      child: builder(context, collapse, overlapsContent),
    );
  }

  @override
  bool shouldRebuild(covariant StickyCollapsingHeaderDelegate oldDelegate) =>
      oldDelegate.expandedExtent != expandedExtent ||
      oldDelegate.collapsedExtent != collapsedExtent ||
      oldDelegate.builder != builder;
}

/// Sticky page header for top-level tabs: the wordmark and large title ease
/// up and away while the title settles into a compact pinned bar.
class StickyPageTitleHeader extends StatelessWidget {
  const StickyPageTitleHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.side = 0,
    this.showWordmark = true,
  });

  final String title;
  final String? subtitle;
  final double side;
  final bool showWordmark;

  static const double _largeTitle = 26;
  static const double _compactTitle = 17;
  static const double _wordmarkSize = 22;

  @override
  Widget build(BuildContext context) {
    final top = stickyHeaderTop(context);
    final scale = textScale(context).clamp(1.0, 2.0);
    final hasSubtitle = subtitle != null && subtitle!.isNotEmpty;
    final markHeight = showWordmark ? _wordmarkSize * 1.85 : 0.0;
    final gap = showWordmark ? 16.0 : 0.0;
    final largeHeight = _largeTitle * 1.25 * scale;
    final compactHeight = _compactTitle * 1.25 * scale;
    final subtitleHeight = hasSubtitle ? 4 + 12 * 1.3 * scale : 0.0;
    final expanded = top + 14 + markHeight + gap + largeHeight + subtitleHeight + 10;
    final collapsed = top + 12 + compactHeight + 10;

    return SliverPersistentHeader(
      pinned: true,
      delegate: StickyCollapsingHeaderDelegate(
        expandedExtent: expanded,
        collapsedExtent: collapsed,
        builder: (context, collapse, overlaps) {
          final factor = (1 - collapse).clamp(0.0, 1.0);
          final titleSize = lerpDouble(_largeTitle, _compactTitle, collapse)!;
          return Stack(
            fit: StackFit.expand,
            children: [
              Positioned(
                left: side,
                right: side,
                bottom: 10,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (showWordmark)
                      ClipRect(
                        child: Align(
                          alignment: AlignmentDirectional.bottomStart,
                          heightFactor: factor,
                          child: Opacity(
                            opacity: factor,
                            child: const Padding(
                              padding: EdgeInsets.only(bottom: 16),
                              child: ElvettWordmark(size: _wordmarkSize),
                            ),
                          ),
                        ),
                      ),
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.serif(
                        titleSize,
                        weight: collapse > 0.6 ? FontWeight.w600 : FontWeight.w500,
                        height: 1.2,
                      ),
                    ),
                    if (hasSubtitle)
                      ClipRect(
                        child: Align(
                          alignment: AlignmentDirectional.topStart,
                          heightFactor: factor,
                          child: Opacity(
                            opacity: factor,
                            child: Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                subtitle!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.caption(12, color: AppColors.textMuted),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
