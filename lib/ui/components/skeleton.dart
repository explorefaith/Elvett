import 'package:flutter/material.dart';

import '../../core/theme/app_motion.dart';

/// A lightweight shimmer placeholder. The sweep is a single repeating
/// gradient; reduced-motion users see a calm static block.
class Skeleton extends StatefulWidget {
  const Skeleton({
    super.key,
    this.width,
    this.height,
    this.radius = 12,
    this.lineCount = 1,
  });

  final double? width;
  final double? height;
  final double radius;
  final int lineCount;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (AppMotion.reduced(context)) {
      if (_controller.isAnimating) _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final base = Theme.of(context).brightness == Brightness.light ? const Color(0xFFE6EBF2) : const Color(0xFF4A4A4A);
    final highlight = Theme.of(context).brightness == Brightness.light ? const Color(0xFFF7F9FC) : const Color(0xFF5C5C5C);
    final borderRadius = BorderRadius.circular(widget.radius);
    final reduced = AppMotion.reduced(context);

    if (reduced) {
      return Container(
        width: widget.width,
        height: widget.height ?? 12,
        decoration: BoxDecoration(color: base, borderRadius: borderRadius),
      );
    }

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final shift = -1.5 + 3.0 * _controller.value;
        return Container(
          width: widget.width,
          height: widget.height ?? 12,
          decoration: BoxDecoration(
            borderRadius: borderRadius,
            gradient: LinearGradient(
              begin: Alignment(shift, 0),
              end: Alignment(shift + 1, 0),
              colors: [base, highlight, base],
              stops: const [0.2, 0.5, 0.8],
            ),
          ),
        );
      },
    );
  }
}

class SkeletonListItem extends StatelessWidget {
  const SkeletonListItem({
    super.key,
    this.height = 72,
    this.hasAvatar = false,
    this.titleLines = 1,
    this.subtitleLines = 1,
  });

  final double height;
  final bool hasAvatar;
  final int titleLines;
  final int subtitleLines;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Skeleton(width: 48, height: 48, radius: 24),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Skeleton(width: double.infinity, height: 16, radius: 6),
              const SizedBox(height: 6),
              if (titleLines > 1) ...[
                ...List.generate(titleLines, (_) => Skeleton(width: double.infinity, height: 12, radius: 6)),
              ] else ...[
                Skeleton(width: double.infinity, height: 16, radius: 6),
              ],
              if (subtitleLines > 1) ...[
                ...List.generate(subtitleLines, (_) => Skeleton(width: 160, height: 12, radius: 6)),
              ] else ...[
                Skeleton(width: 160, height: 12, radius: 6),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
