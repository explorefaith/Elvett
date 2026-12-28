import 'package:flutter/material.dart';

import './app_colors.dart';
import './app_motion.dart';
import './app_spacing.dart';
import './app_text.dart';

const _pageTransitions = PageTransitionsTheme(
  builders: {
    TargetPlatform.android: ElvettPageTransitionsBuilder(),
    TargetPlatform.iOS: ElvettPageTransitionsBuilder(),
    TargetPlatform.fuchsia: ElvettPageTransitionsBuilder(),
    TargetPlatform.linux: ElvettPageTransitionsBuilder(),
    TargetPlatform.macOS: ElvettPageTransitionsBuilder(),
    TargetPlatform.windows: ElvettPageTransitionsBuilder(),
  },
);

ThemeData buildThemeData() => ThemeData(
  useMaterial3: true,
  scaffoldBackgroundColor: AppColors.white,
  pageTransitionsTheme: _pageTransitions,
  colorScheme: const ColorScheme.light(
    primary: AppColors.ink,
    secondary: AppColors.brand,
    surface: AppColors.white,
    error: AppColors.danger,
    onPrimary: AppColors.white,
    onSecondary: AppColors.white,
    onSurface: AppColors.ink,
    onError: AppColors.white,
    brightness: Brightness.light,
  ),
  textTheme: TextTheme(
    displayLarge: AppText.serif(44, weight: FontWeight.w500),
    displayMedium: AppText.serif(34, weight: FontWeight.w500),
    displaySmall: AppText.serif(24, weight: FontWeight.w500),
    headlineLarge: AppText.serif(22, weight: FontWeight.w600),
    headlineMedium: AppText.serif(18, weight: FontWeight.w500),
    headlineSmall: AppText.serif(16, weight: FontWeight.w500),
    titleLarge: AppText.serif(20, weight: FontWeight.w600),
    titleMedium: AppText.serif(16, weight: FontWeight.w500),
    titleSmall: AppText.serif(14, weight: FontWeight.w500),
    bodyLarge: AppText.sans(16),
    bodyMedium: AppText.sans(14),
    bodySmall: AppText.sans(12),
    labelLarge: AppText.label(13),
    labelMedium: AppText.label(12),
    labelSmall: AppText.label(11),
  ),
  elevatedButtonTheme: ElevatedButtonThemeData(
    style: ElevatedButton.styleFrom(
      backgroundColor: AppColors.white,
      foregroundColor: AppColors.ink,
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      side: const BorderSide(color: AppColors.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: OutlinedButton.styleFrom(
      foregroundColor: AppColors.ink,
      backgroundColor: AppColors.white,
      side: const BorderSide(color: AppColors.line),
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
    ),
  ),
  textButtonTheme: TextButtonThemeData(
    style: TextButton.styleFrom(
      foregroundColor: AppColors.ink,
      minimumSize: const Size(double.infinity, 44),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
    ),
  ),
  inputDecorationTheme: InputDecorationTheme(
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: AppColors.border)),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: AppColors.border)),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: AppColors.focus, width: 1.2)),
    filled: true,
    fillColor: AppColors.white,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
    hintStyle: AppText.caption(12, color: AppColors.textFaint),
  ),
  snackBarTheme: SnackBarThemeData(
    behavior: SnackBarBehavior.floating,
    backgroundColor: AppColors.glassFillStrong,
    elevation: 0,
    contentTextStyle: AppText.sans(13, weight: FontWeight.w600, color: AppColors.ink),
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(22),
      side: const BorderSide(color: AppColors.line),
    ),
  ),
  progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.textPrimary),
);

ThemeData build() => buildThemeData();
