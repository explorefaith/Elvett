import 'package:elvett/ui/components/elvett_mark.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Elvett mark renders', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Center(child: ElvettMark(size: 48)),
        ),
      ),
    );

    expect(find.byType(ElvettMark), findsOneWidget);
  });
}
