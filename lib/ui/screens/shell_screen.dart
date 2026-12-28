import 'package:flutter/material.dart';

import '../../ui/components/ambient_backdrop.dart';
import '../../ui/components/dock.dart';
import 'downloads/downloads_screen.dart';
import 'home/home_screen.dart';
import 'profile/profile_screen.dart';
import 'search/search_screen.dart';

class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key});

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> {
  int _selectedIndex = 0;
  final Set<int> _visited = {0};
  static const _pages = [
    HomeScreen(),
    SearchScreen(),
    DownloadsScreen(),
    ProfileScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      resizeToAvoidBottomInset: false,
      body: AmbientBackdrop(
        // Tabs are built when first opened, so launching the app does not also
        // fetch or lay out Search, Downloads and Profile behind the home page.
        child: IndexedStack(
          index: _selectedIndex,
          children: [
            for (var index = 0; index < _pages.length; index += 1)
              _visited.contains(index) ? _pages[index] : const SizedBox.shrink(),
          ],
        ),
      ),
      bottomNavigationBar: GlassDock(
        selectedIndex: _selectedIndex,
        onChanged: (i) => setState(() {
          _selectedIndex = i;
          _visited.add(i);
        }),
        items: const [
          GlassDockItem(icon: Icons.grid_view_outlined, selectedIcon: Icons.grid_view_rounded, label: 'Discover'),
          GlassDockItem(icon: Icons.search_outlined, selectedIcon: Icons.search_rounded, label: 'Search'),
          GlassDockItem(icon: Icons.download_outlined, selectedIcon: Icons.download_rounded, label: 'Downloads'),
          GlassDockItem(icon: Icons.person_outline_rounded, selectedIcon: Icons.person_rounded, label: 'Profile'),
        ],
      ),
    );
  }
}
