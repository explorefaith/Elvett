import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'core/theme/app_colors.dart';
import 'core/theme/app_scroll.dart';
import 'core/theme/app_theme.dart';
import 'ui/screens/splash_screen.dart';

class MeowPackApp extends StatefulWidget {
  const MeowPackApp({super.key});

  @override
  State<MeowPackApp> createState() => _MeowPackAppState();
}

class _MeowPackAppState extends State<MeowPackApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangePlatformBrightness() {
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final brightness = WidgetsBinding.instance.platformDispatcher.platformBrightness;
    AppColors.sync(brightness);
    final iconBrightness = brightness == Brightness.dark ? Brightness.light : Brightness.dark;
    SystemChrome.setSystemUIOverlayStyle(
      SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: iconBrightness,
        systemNavigationBarColor: Colors.transparent,
        systemNavigationBarIconBrightness: iconBrightness,
      ),
    );
    return MaterialApp(
      title: 'MeowPack',
      debugShowCheckedModeBanner: false,
      theme: buildThemeData(),
      darkTheme: buildDarkThemeData(),
      themeMode: ThemeMode.system,
      scrollBehavior: const AppScrollBehavior(),
      home: const SplashScreen(),
    );
  }
}
