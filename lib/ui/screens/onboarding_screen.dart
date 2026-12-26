import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../ui/components/ambient_backdrop.dart';
import '../../ui/components/elvett_mark.dart';
import '../../ui/components/glass_button.dart';
import '../../ui/components/glass_panel.dart';
import 'shell_screen.dart';

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _page = 0;

  static const _slides = [
    _Slide(
      icon: Icons.auto_awesome_rounded,
      title: 'Quiet, thoughtful picks',
      body: 'Elvett surfaces published Android apps and games without noisy ads or fake rankings.',
    ),
    _Slide(
      icon: Icons.verified_user_outlined,
      title: 'Verified releases',
      body: 'Downloads come from trusted GitHub release assets and are checked against a SHA-256 checksum before install.',
    ),
    _Slide(
      icon: Icons.install_mobile_rounded,
      title: 'Yours to keep',
      body: 'Save apps, follow your download queue and manage installs right from your phone.',
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    await AppServices.instance.preferences.completeOnboarding();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      ElvettPageRoute(builder: (_) => const ShellScreen()),
    );
  }

  void _next() {
    if (_page >= _slides.length - 1) {
      _finish();
    } else {
      _controller.nextPage(duration: AppMotion.normal, curve: AppMotion.ease);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: AmbientBackdrop(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Column(
              children: [
                Row(
                  children: [
                    const ElvettWordmark(size: 20),
                    const Spacer(),
                    TextButton(onPressed: _finish, child: const Text('Skip')),
                  ],
                ),
                Expanded(
                  child: PageView.builder(
                    controller: _controller,
                    itemCount: _slides.length,
                    onPageChanged: (index) => setState(() => _page = index),
                    itemBuilder: (context, index) {
                      final slide = _slides[index];
                      return Center(
                        child: GlassPanel(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 84,
                                height: 84,
                                decoration: BoxDecoration(
                                  color: AppColors.bronzeSoft,
                                  borderRadius: BorderRadius.circular(26),
                                ),
                                child: Icon(slide.icon, size: 38, color: AppColors.bronze),
                              ),
                              const SizedBox(height: 22),
                              Text(
                                slide.title,
                                textAlign: TextAlign.center,
                                style: AppText.serif(26, weight: FontWeight.w600),
                              ),
                              const SizedBox(height: 10),
                              Text(
                                slide.body,
                                textAlign: TextAlign.center,
                                style: AppText.sans(14, color: AppColors.inkSoft, height: 1.45),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List.generate(
                    _slides.length,
                    (index) => AnimatedContainer(
                      duration: AppMotion.fast,
                      margin: const EdgeInsets.symmetric(horizontal: 4),
                      width: index == _page ? 22 : 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: index == _page ? AppColors.ink : AppColors.faint,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                GlassButton(
                  text: _page >= _slides.length - 1 ? 'Get started' : 'Continue',
                  onPressed: _next,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Slide {
  const _Slide({required this.icon, required this.title, required this.body});
  final IconData icon;
  final String title;
  final String body;
}
