import 'package:flutter/material.dart';
import '../../core/theme/app_motion.dart';
import '../../core/utils/haptics.dart';

class Pressable extends StatefulWidget {
  const Pressable({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.scaleDown = 0.97,
    this.haptic = HapticLevel.light,
    this.hoverScale = 1.015,
  });

  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final double scaleDown;
  final HapticLevel haptic;
  final double hoverScale;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _scale;
  bool _hovered = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: AppMotion.fast);
    _scale = Tween<double>(begin: 1, end: widget.scaleDown)
        .animate(CurvedAnimation(parent: _controller, curve: AppMotion.ease));
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _down() {
    if (widget.onTap == null && widget.onLongPress == null) return;
    if (AppMotion.reduced(context)) return;
    _controller.forward();
  }

  void _up() {
    _controller.reverse();
  }

  @override
  Widget build(BuildContext context) {
    final interactive = widget.onTap != null || widget.onLongPress != null;
    final reduced = AppMotion.reduced(context);
    final hoverScale = _hovered && interactive && !reduced ? widget.hoverScale : 1.0;
    return MouseRegion(
      cursor: interactive ? SystemMouseCursors.click : SystemMouseCursors.basic,
      onEnter: (_) {
        if (interactive && !_hovered) setState(() => _hovered = true);
      },
      onExit: (_) {
        if (_hovered) setState(() => _hovered = false);
      },
      child: Semantics(
        button: interactive,
        enabled: interactive,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _down(),
        onTapUp: (_) => _up(),
        onTapCancel: _up,
        onTap: widget.onTap == null
            ? null
            : () {
                AppHaptics.fire(widget.haptic);
                widget.onTap?.call();
              },
        onLongPress: widget.onLongPress == null
            ? null
            : () {
                AppHaptics.fire(widget.haptic);
                widget.onLongPress?.call();
              },
          child: AnimatedScale(
            scale: hoverScale,
            duration: reduced ? Duration.zero : AppMotion.fast,
            curve: AppMotion.ease,
            child: ScaleTransition(scale: _scale, child: widget.child),
          ),
        ),
      ),
    );
  }
}
