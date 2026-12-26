import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

class ElvettMark extends StatelessWidget {
  const ElvettMark({super.key, this.size = 32, this.color = AppColors.ink, this.accent = AppColors.bronze});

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
    final scale = size.width / 40;
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.2 * scale
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final r = RRect.fromRectAndRadius(
      Rect.fromLTWH(2 * scale, 2 * scale, 36 * scale, 36 * scale),
      Radius.circular(8 * scale),
    );
    canvas.drawRRect(r, stroke);
    final line = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.8 * scale
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(Offset(7 * scale, 13 * scale), Offset(33 * scale, 13 * scale), line);
    canvas.drawLine(Offset(7 * scale, 20 * scale), Offset(25 * scale, 20 * scale), line);
    canvas.drawLine(Offset(7 * scale, 27 * scale), Offset(33 * scale, 27 * scale), line);
    final dot = Paint()..color = accent..style = PaintingStyle.fill;
    canvas.drawCircle(Offset(30.5 * scale, 19.5 * scale), 2.6 * scale, dot);
  }

  @override
  bool shouldRepaint(covariant _MarkPainter oldDelegate) => false;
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
        ElvettMark(size: size * 1.5, color: color),
        SizedBox(width: size * 0.45),
        Text('Elvett', style: AppText.sans(size, weight: FontWeight.w700, color: color, letterSpacing: -0.8)),
      ],
    );
  }
}
