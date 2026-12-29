import 'package:flutter/material.dart';

/// MeowPack's single source of colour truth.
///
/// Colours resolve from the active brightness so the app can switch between
/// the sky-blue daytime palette and the navy night palette without every
/// widget having to reach into [Theme]. [sync] is called by the root app
/// whenever the platform brightness changes.
class AppColors {
  const AppColors._();

  static Brightness _brightness = Brightness.light;

  static void sync(Brightness brightness) {
    _brightness = brightness;
  }

  static bool get _dark => _brightness == Brightness.dark;

  // Raw constants that should not flip with the theme ----------------------
  static const white = Color(0xFFFFFFFF);
  static const pink = Color(0xFFF7BFCE);
  static const sky = Color(0xFFCFEEFF);
  static const primaryBlue = Color(0xFF1F6FE0);
  static const navy = Color(0xFF14245F);

  // Brand scale -------------------------------------------------------------
  static Color get ink => _dark ? const Color(0xFFF2F7FF) : const Color(0xFF14245F);
  static Color get inkSoft => _dark ? const Color(0xFFD6E4FF) : const Color(0xFF2A3D78);
  static Color get muted => _dark ? const Color(0xFFA9BDEC) : const Color(0xFF4E5F8F);
  static Color get faint => _dark ? const Color(0xFF8FA5D9) : const Color(0xFF64739B);
  static Color get line => _dark ? const Color(0x33FFFFFF) : const Color(0x2414245F);
  static Color get lineSoft => _dark ? const Color(0x1FFFFFFF) : const Color(0x1214245F);
  static Color get bronze => brand;
  static Color get bronzeBright => brandBright;
  static Color get danger => _dark ? const Color(0xFFFF8A80) : const Color(0xFFC0392B);
  static Color get success => _dark ? const Color(0xFF6FD3A0) : const Color(0xFF1F7A4D);
  static Color get glassTint => _dark ? const Color(0xFF1E3472) : const Color(0xFFEAF6FF);
  static Color get glassFill => _dark ? const Color(0xCC1B2F6B) : const Color(0xD9FFFFFF);
  static Color get glassFillStrong => _dark ? const Color(0xF21B2F6B) : const Color(0xF2FFFFFF);
  static Color get glassRim => _dark ? const Color(0x40FFFFFF) : const Color(0xFFFFFFFF);
  static Color get shadow => _dark ? const Color(0x52000000) : const Color(0x1A14245F);
  static Color get shadowStrong => _dark ? const Color(0x66000000) : const Color(0x2914245F);

  // Semantic aliases --------------------------------------------------------
  static Color get background => _dark ? const Color(0xFF14245F) : const Color(0xFFCFEEFF);
  static Color get surface => _dark ? const Color(0xFF1B2F6B) : const Color(0xFFFFFFFF);
  static Color get surfaceMuted => _dark ? const Color(0xFF22397C) : const Color(0xFFEAF7FF);
  static Color get textPrimary => ink;
  static Color get textSecondary => inkSoft;
  static Color get textMuted => muted;
  static Color get textFaint => faint;
  static Color get border => line;
  static Color get borderSubtle => lineSoft;
  static Color get focus => _dark ? const Color(0xFF7FB2FF) : primaryBlue;
  static Color get focusRing => _dark ? const Color(0x6688BBFF) : const Color(0x591F6FE0);
  static Color get brand => _dark ? const Color(0xFF5B9BFF) : primaryBlue;
  static Color get brandBright => _dark ? const Color(0xFF8AB8FF) : const Color(0xFF3B86EF);
  static Color get brandSurface => _dark ? const Color(0xFF24407F) : const Color(0xFFE4F1FF);

  // Status colours and their tinted surfaces -------------------------------
  static Color get successSurface => _dark ? const Color(0xFF1D3F46) : const Color(0xFFE1F4EA);
  static Color get errorSurface => _dark ? const Color(0xFF4A2430) : const Color(0xFFFCE8E6);
  static Color get warning => _dark ? const Color(0xFFFFC56E) : const Color(0xFF8A5A12);
  static Color get warningSurface => _dark ? const Color(0xFF4A3A22) : const Color(0xFFFFF1D6);
  static Color get info => _dark ? const Color(0xFF7FB2FF) : const Color(0xFF1A66D4);
  static Color get infoSurface => _dark ? const Color(0xFF223E78) : const Color(0xFFE4F1FF);
  static Color get accent => _dark ? const Color(0xFFF7BFCE) : const Color(0xFFA94063);
  static Color get accentSurface => _dark ? const Color(0xFF4A315F) : const Color(0xFFFDE9EE);
  static Color get neutral => _dark ? const Color(0xFFB7C6E8) : const Color(0xFF4E5F8F);
  static Color get neutralSurface => _dark ? const Color(0xFF24386E) : const Color(0xFFE8F0FB);
  static Color get gameAccent => _dark ? const Color(0xFFF7BFCE) : const Color(0xFFA94063);
  static Color get gameAccentSurface => _dark ? const Color(0xFF4A315F) : const Color(0xFFFDE9EE);

  // Supporting fills and icon accents --------------------------------------
  static Color get star => _dark ? const Color(0xFFFFD166) : const Color(0xFFD99A1E);
  static Color get starEmpty => _dark ? const Color(0xFF3B528F) : const Color(0xFFC9D8EA);
  static Color get skeletonBase => _dark ? const Color(0xFF22376F) : const Color(0xFFDCEBF8);
  static Color get skeletonHighlight => _dark ? const Color(0xFF2B4488) : const Color(0xFFF3FAFF);
  static Color get stickyShadow => _dark ? const Color(0x6614245F) : const Color(0x1F14245F);
  static Color get shadowSoft => _dark ? const Color(0x40000000) : const Color(0x1214245F);
  static Color get shadowMedium => _dark ? const Color(0x59000000) : const Color(0x1F14245F);
}
