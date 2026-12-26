import 'package:flutter/material.dart';

import './app_colors.dart';
import './app_text.dart';

ThemeData buildThemeData() => ThemeData(
  useMaterial3: true,
  scaffoldBackgroundColor: AppColors.white,
  colorScheme: const ColorScheme.light(
    primary: AppColors.ink,
    secondary: AppColors.bronze,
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
      backgroundColor: AppColors.ink,
      foregroundColor: AppColors.white,
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: OutlinedButton.styleFrom(
      foregroundColor: AppColors.ink,
      side: const BorderSide(color: AppColors.ink, width: 1),
      elevation: 0,
      minimumSize: const Size(double.infinity, 56),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  ),
  textButtonTheme: TextButtonThemeData(
    style: TextButton.styleFrom(
      foregroundColor: AppColors.ink,
      minimumSize: const Size(double.infinity, 44),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
  ),
  inputDecorationTheme: InputDecorationTheme(
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: AppColors.faint)),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: AppColors.faint)),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: AppColors.ink, width: 1.5)),
    filled: true,
    fillColor: AppColors.bronzeSoft,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
    hintStyle: AppText.caption(12, color: AppColors.faint),
  ),
  progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.ink),
);

ThemeData build() => buildThemeData();
