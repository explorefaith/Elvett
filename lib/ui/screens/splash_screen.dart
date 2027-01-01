import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../ui/components/ambient_backdrop.dart';
import '../../ui/components/meowpack_mark.dart';
import 'onboarding_screen.dart';
import 'shell_screen.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(AppServices.instance.updates.checkForUpdate());
    _goNext();
  }

  Future<void> _goNext() async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    if (!mounted) return;
    final needsOnboarding = !AppServices.instance.preferences.onboardingCompleted;
    final next = needsOnboarding ? const OnboardingScreen() : const ShellScreen();
    Navigator.of(context).pushReplacement(
      MeowPackPageRoute(builder: (_) => next),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: AmbientBackdrop(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const MeowPackMark(size: 96),
              const SizedBox(height: 18),
              Text('MeowPack', style: AppText.serif(30, weight: FontWeight.w600, letterSpacing: -0.6)),
              const SizedBox(height: 6),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: Text(
                  'A quiet marketplace for Android apps and games.',
                  textAlign: TextAlign.center,
                  style: AppText.caption(12, color: AppColors.textMuted),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
