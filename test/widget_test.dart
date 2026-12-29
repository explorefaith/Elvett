import 'package:meowpack/ui/components/meowpack_mark.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('MeowPack mark renders', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Center(child: MeowPackMark(size: 48)),
        ),
      ),
    );

    expect(find.byType(MeowPackMark), findsOneWidget);
  });
}
