import 'package:flutter/material.dart';

import '../../core/theme/app_motion.dart';

/// Pointer hover lift for pointer-driven devices, with a builder that exposes
/// the hovered state so icon and wave artwork can react subtly. Touch devices
/// simply receive the resting state. Reduced-motion preferences disable the
/// transform.
class HoverLift extends StatefulWidget {
  const HoverLift({super.key, required this.builder, this.enabled = true});

  final Widget Function(BuildContext context, bool hovered) builder;
  final bool enabled;

  @override
  State<HoverLift> createState() => _HoverLiftState();
}

class _HoverLiftState extends State<HoverLift> {
  bool _hovered = false;

  void _setHovered(bool value) {
    if (_hovered == value) return;
    setState(() => _hovered = value);
  }

  @override
  Widget build(BuildContext context) {
    // Touch devices never hover; avoid building implicit animation layers for
    // every card in a grid.
    final platform = Theme.of(context).platform;
    if (platform == TargetPlatform.android || platform == TargetPlatform.iOS || platform == TargetPlatform.fuchsia) {
      return widget.builder(context, false);
    }
    final reduced = AppMotion.reduced(context);
    final active = _hovered && widget.enabled && !reduced;
    final duration = reduced ? Duration.zero : const Duration(milliseconds: 240);
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => _setHovered(true),
      onExit: (_) => _setHovered(false),
      child: AnimatedSlide(
        offset: active ? const Offset(0, -0.018) : Offset.zero,
        duration: duration,
        curve: AppMotion.ease,
        child: AnimatedScale(
          scale: active ? 1.012 : 1,
          duration: duration,
          curve: AppMotion.ease,
          child: widget.builder(context, active),
        ),
      ),
    );
  }
}
