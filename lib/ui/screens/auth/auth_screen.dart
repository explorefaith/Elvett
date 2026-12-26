import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../components/ambient_backdrop.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_button.dart';
import '../../components/glass_field.dart';
import '../../components/glass_panel.dart';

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
    final isWide = MediaQuery.of(context).size.width >= 700;

    return Scaffold(
      body: AmbientBackdrop(
        child: SafeArea(
          child: Stack(
            children: [
              Positioned(
                top: 4,
                left: 8,
                child: IconButton(
                  icon: const Icon(Icons.arrow_back_rounded, color: AppColors.ink),
                  onPressed: () => Navigator.of(context).maybePop(),
                  tooltip: 'Back',
                ),
              ),
              Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(20, 56, 20, 28),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: isWide ? 460 : double.infinity),
                    child: GlassPanel(
                      padding: const EdgeInsets.all(22),
                      elevation: 1,
                      child: Form(
                        key: _formKey,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Center(child: ElvettMark(size: 52)),
                            const SizedBox(height: 14),
                            Center(
                              child: Text(
                                _showSignup ? 'Create your account' : 'Welcome back',
                                style: AppText.serif(24, weight: FontWeight.w600),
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
                              Container(
                                width: double.infinity,
                                margin: const EdgeInsets.only(bottom: 14),
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: AppColors.bronzeSoft,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  'Elvett is running without a backend. Browsing works, but signing in is disabled in this build.',
                                  style: AppText.caption(11, color: AppColors.inkSoft),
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
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: AppColors.danger.withValues(alpha: 0.08),
                                  borderRadius: BorderRadius.circular(10),
                                ),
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
                            Center(
                              child: TextButton(
                                onPressed: _submitting
                                    ? null
                                    : () => setState(() {
                                          _showSignup = !_showSignup;
                                          _error = '';
                                        }),
                                child: Text(
                                  _showSignup
                                      ? 'Already have an account? Sign in'
                                      : 'New to Elvett? Create an account',
                                ),
                              ),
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
