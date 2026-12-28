import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

/// The Elvett seal: an ink disc with an "E" cut out of it and a bronze pearl
/// set in the counter. The cut-out lets whatever paper it sits on show through.
class ElvettMark extends StatelessWidget {
  const ElvettMark({super.key, this.size = 32, this.color = AppColors.ink, this.accent = AppColors.bronzeBright});

  final double size;
  final Color color;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(size: Size.square(size), painter: _MarkPainter(color: color, accent: accent));
  }
}

class _MarkPainter extends CustomPainter {
  const _MarkPainter({required this.color, required this.accent});
  final Color color;
  final Color accent;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 108;
    canvas.save();
    canvas.scale(scale);

    final cutout = Path()
      ..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(38, 34, 7.5, 40), const Radius.circular(3.75)))
      ..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(38, 34, 30, 7.5), const Radius.circular(3.75)))
      ..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(38, 50.5, 18, 7), const Radius.circular(3.5)))
      ..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(38, 66.5, 30, 7.5), const Radius.circular(3.75)))
      ..addOval(Rect.fromCircle(center: const Offset(69, 54), radius: 6.2));
    final disc = Path()..addOval(Rect.fromCircle(center: const Offset(54, 54), radius: 35));
    final seal = Path.combine(PathOperation.difference, disc, cutout);

    canvas.drawPath(seal, Paint()..color = color);
    canvas.drawCircle(const Offset(69, 54), 4.6, Paint()..color = accent);
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _MarkPainter oldDelegate) => oldDelegate.color != color || oldDelegate.accent != accent;
}

class ElvettWordmark extends StatelessWidget {
  const ElvettWordmark({super.key, this.size = 16, this.color = AppColors.ink});
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ElvettMark(size: size * 1.85, color: color),
        SizedBox(width: size * 0.42),
        Text('Elvett', style: AppText.serif(size, weight: FontWeight.w600, color: color, letterSpacing: -0.4)),
      ],
    );
  }
}
