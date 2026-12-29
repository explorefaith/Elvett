import 'package:flutter/material.dart';

/// MeowPack's single source of colour truth.
///
/// The app is intentionally monochrome: a pure white page, ink text and
/// neutral surfaces. Only the mascot artwork adds colour. Status colours are
/// muted neutrals (red is kept solely for errors) so the interface stays calm
/// and fast to read.
class AppColors {
  const AppColors._();

  // Raw constants -----------------------------------------------------------
  static const white = Color(0xFFFFFFFF);
  static const pink = Color(0xFFF7BFCE);
  static const sky = Color(0xFFCFEEFF);
  static const primaryBlue = Color(0xFF1F6FE0);
  static const navy = Color(0xFF14245F);

  // Brand scale -------------------------------------------------------------
  static const ink = Color(0xFF141414);
  static const inkSoft = Color(0xFF3F3F46);
  // Both muted steps pass WCAG AA (4.5:1) on white for normal-size text.
  static const muted = Color(0xFF67676F);
  static const faint = Color(0xFF74747C);
  static const line = Color(0x1A141414);
  static const lineSoft = Color(0x0F141414);
  static const bronze = Color(0xFF141414);
  static const bronzeBright = Color(0xFF3F3F46);
  static const danger = Color(0xFFB3261E);
  static const success = Color(0xFF3F3F46);
  static const glassTint = Color(0xFFF6F7F9);
  static const glassFill = Color(0xD9FFFFFF);
  static const glassFillStrong = Color(0xF2FFFFFF);
  static const glassRim = Color(0xFFFFFFFF);
  static const shadow = Color(0x12141414);
  static const shadowStrong = Color(0x1F141414);

  // Semantic aliases --------------------------------------------------------
  static const background = white;
  static const surface = white;
  static const surfaceMuted = Color(0xFFF7F8FA);
  static const textPrimary = ink;
  static const textSecondary = inkSoft;
  static const textMuted = muted;
  static const textFaint = faint;
  static const border = line;
  static const borderSubtle = lineSoft;
  static const focus = ink;
  static const focusRing = Color(0x303F3F46);
  static const brand = ink;
  static const brandBright = inkSoft;
  static const brandSurface = Color(0xFFF2F4F7);

  // Status colours and their neutral tinted surfaces ------------------------
  static const successSurface = Color(0xFFEEF1F5);
  static const errorSurface = Color(0xFFF8E7E4);
  static const warning = Color(0xFF5B5B60);
  static const warningSurface = Color(0xFFF1F2F4);
  static const info = Color(0xFF3F3F46);
  static const infoSurface = Color(0xFFEEF1F5);
  static const accent = Color(0xFF3F3F46);
  static const accentSurface = Color(0xFFEEF1F5);
  static const neutral = Color(0xFF5B6472);
  static const neutralSurface = Color(0xFFEEF1F5);
  static const gameAccent = Color(0xFF3F3F46);
  static const gameAccentSurface = Color(0xFFEEF1F5);

  // Supporting fills and icon accents --------------------------------------
  static const star = Color(0xFF3F3F46);
  static const starEmpty = Color(0xFFD8DCE3);
  static const skeletonBase = Color(0xFFECEEF2);
  static const skeletonHighlight = Color(0xFFF7F8FA);
  static const stickyShadow = Color(0x12141414);
  static const shadowSoft = Color(0x0F000000);
  static const shadowMedium = Color(0x1F141414);
}
