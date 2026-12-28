import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/haptics.dart';
import '../../../core/utils/responsive.dart';
import '../../components/ambient_backdrop.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_button.dart';
import '../../components/glass_field.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/liquid_glass.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();
  String _error = '';
  bool _submitting = false;
  bool _showSignup = false;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passCtrl.dispose();
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _submitting = true;
      _error = '';
    });

    final auth = AppServices.instance.auth;
    final email = _emailCtrl.text.trim();
    final password = _passCtrl.text;
    final name = _nameCtrl.text.trim();
    final error = _showSignup
        ? await auth.signUp(email: email, password: password, displayName: name)
        : await auth.signIn(email: email, password: password);

    if (!mounted) return;
    if (error == null) {
      AppHaptics.success();
    } else {
      AppHaptics.error();
    }
    setState(() {
      _submitting = false;
      _error = error ?? '';
    });
    if (error == null) {
      if (mounted) Navigator.of(context).pop(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = AppServices.instance.auth;
    final width = MediaQuery.sizeOf(context).width;
    final isWide = width >= 700;
    final side = contentGutter(context);
    final compact = width < 340;

    return Scaffold(
      body: AmbientBackdrop(
        child: SafeArea(
          child: Stack(
            children: [
              Positioned(
                top: 4,
                left: 8,
                child: GlassIconButton(
                  icon: Icons.arrow_back_rounded,
                  size: 42,
                  tooltip: 'Back',
                  onPressed: () => Navigator.of(context).maybePop(),
                ),
              ),
              Center(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(side, 60, side, 28),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: isWide ? 460 : double.infinity),
                    child: GlassPanel(
                      padding: EdgeInsets.all(compact ? 18 : 22),
                      radius: 26,
                      child: Form(
                        key: _formKey,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Center(child: ElvettMark(size: 64)),
                            const SizedBox(height: 14),
                            Center(
                              child: Text(
                                _showSignup ? 'Create your account' : 'Welcome back',
                                style: AppText.serif(compact ? 22 : 24, weight: FontWeight.w600),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Center(
                              child: Text(
                                _showSignup
                                    ? 'Save apps, write reviews and keep your downloads in one place.'
                                    : 'Sign in to sync your saved apps and reviews.',
                                textAlign: TextAlign.center,
                                style: AppText.caption(12, color: AppColors.muted),
                              ),
                            ),
                            const SizedBox(height: 22),
                            if (!auth.isConfigured) ...[
                              Padding(
                                padding: const EdgeInsets.only(bottom: 14),
                                child: LiquidGlass(
                                  width: double.infinity,
                                  radius: 14,
                                  elevated: false,
                                  padding: const EdgeInsets.all(12),
                                  child: Text(
                                    'Elvett is running without a backend. Browsing works, but signing in is disabled in this build.',
                                    style: AppText.caption(11, color: AppColors.inkSoft),
                                  ),
                                ),
                              ),
                            ],
                            GlassTextField(
                              label: 'Email',
                              hint: 'you@example.com',
                              controller: _emailCtrl,
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              validator: (value) {
                                final text = (value ?? '').trim();
                                if (text.isEmpty || !text.contains('@')) return 'Enter a valid email address';
                                return null;
                              },
                            ),
                            const SizedBox(height: 12),
                            GlassTextField(
                              label: 'Password',
                              hint: 'At least 6 characters',
                              controller: _passCtrl,
                              obscureText: true,
                              textInputAction: _showSignup ? TextInputAction.next : TextInputAction.done,
                              onSubmitted: _showSignup ? null : (_) => _submit(),
                              validator: (value) {
                                if ((value ?? '').length < 6) return 'Use at least 6 characters';
                                return null;
                              },
                            ),
                            if (_showSignup) ...[
                              const SizedBox(height: 12),
                              GlassTextField(
                                label: 'Display name',
                                hint: 'How should we call you?',
                                controller: _nameCtrl,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _submit(),
                                validator: (value) {
                                  final text = (value ?? '').trim();
                                  if (text.length < 2) return 'Enter your name';
                                  return null;
                                },
                              ),
                            ],
                            if (_error.isNotEmpty) ...[
                              const SizedBox(height: 12),
                              LiquidGlass(
                                width: double.infinity,
                                radius: 14,
                                elevated: false,
                                padding: const EdgeInsets.all(10),
                                child: Text(_error, style: AppText.caption(11, color: AppColors.danger)),
                              ),
                            ],
                            const SizedBox(height: 20),
                            GlassButton(
                              text: _submitting
                                  ? (_showSignup ? 'Creating account…' : 'Signing in…')
                                  : (_showSignup ? 'Create account' : 'Sign in'),
                              onPressed: _submitting || !auth.isConfigured ? null : _submit,
                            ),
                            const SizedBox(height: 10),
                            GlassButton(
                              text: _showSignup
                                  ? 'Already have an account? Sign in'
                                  : 'New to Elvett? Create an account',
                              style: GlassButtonStyle.glass,
                              height: 46,
                              onPressed: _submitting
                                  ? null
                                  : () => setState(() {
                                        _showSignup = !_showSignup;
                                        _error = '';
                                      }),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
