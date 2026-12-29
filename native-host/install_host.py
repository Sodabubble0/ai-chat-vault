#!/usr/bin/env python3
"""
One-click installer for AI Chat Vault Native Messaging Host (Chrome & Edge on Windows).
Automatically discovers the unpacked extension ID from local Chrome & Edge profiles,
writes the native host manifest + .bat launcher, and registers HKCU registry keys
(no administrator privileges required).
"""

import glob
import json
import os
import sys
import winreg

HOST_NAME = 'com.aichatvault.native'
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
EXT_ROOT = os.path.normpath(os.path.dirname(SCRIPT_DIR))


def norm_path_lower(p):
    return os.path.normcase(os.path.normpath(os.path.abspath(p)))


def discover_extension_ids():
    """Scan local Chrome & Edge Preferences files to find the installed AI Chat Vault extension ID(s)."""
    target_root = norm_path_lower(EXT_ROOT)
    found_ids = set()

    local_app_data = os.environ.get('LOCALAPPDATA', '')
    if not local_app_data:
        return []

    browser_bases = [
        os.path.join(local_app_data, 'Google', 'Chrome', 'User Data'),
        os.path.join(local_app_data, 'Microsoft', 'Edge', 'User Data'),
        os.path.join(local_app_data, 'BraveSoftware', 'Brave-Browser', 'User Data'),
    ]

    for base in browser_bases:
        if not os.path.isdir(base):
            continue
        pref_files = (
            glob.glob(os.path.join(base, '*', 'Secure Preferences')) +
            glob.glob(os.path.join(base, '*', 'Preferences'))
        )
        for pref_path in pref_files:
            try:
                with open(pref_path, 'r', encoding='utf-8') as f:
                    prefs = json.load(f)
                settings = prefs.get('extensions', {}).get('settings', {})
                for ext_id, info in settings.items():
                    if not isinstance(info, dict):
                        continue
                    ext_path = info.get('path') or ''
                    if ext_path and norm_path_lower(ext_path) == target_root:
                        found_ids.add(ext_id)
                        continue
                    # Fallback match by extension name
                    m = info.get('manifest') or {}
                    if isinstance(m, dict) and 'AI Chat Vault' in str(m.get('name', '')):
                        found_ids.add(ext_id)
            except Exception:
                continue

    return sorted(found_ids)


def write_launcher_bat():
    bat_path = os.path.join(SCRIPT_DIR, 'ai_vault_host.bat')
    python_exe = sys.executable
    # Use %~dp0 so Chinese folder names in the path never suffer codepage mismatch in cmd.exe
    content = f'@echo off\r\n"{python_exe}" -u "%~dp0host.py"\r\n'
    with open(bat_path, 'w', encoding='mbcs', errors='replace') as f:
        f.write(content)
    return bat_path


def write_host_manifest(bat_path, ext_ids):
    manifest_path = os.path.join(SCRIPT_DIR, f'{HOST_NAME}.json')
    data = {
        'name': HOST_NAME,
        'description': 'AI Chat Vault Local Disk Storage Bridge (Zero C-drive bloat, permanent auth)',
        'path': bat_path,
        'type': 'stdio',
        'allowed_origins': [f'chrome-extension://{eid}/' for eid in ext_ids]
    }
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    return manifest_path


def register_hkcu(manifest_path):
    reg_paths = [
        rf'Software\Google\Chrome\NativeMessagingHosts\{HOST_NAME}',
        rf'Software\Microsoft\Edge\NativeMessagingHosts\{HOST_NAME}',
        rf'Software\Chromium\NativeMessagingHosts\{HOST_NAME}',
    ]
    for rp in reg_paths:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rp) as key:
            winreg.SetValueEx(key, '', 0, winreg.REG_SZ, manifest_path)


def main():
    print('====================================================')
    print('  AI 对话收藏馆 - 本地直存桥接 一键安装程序')
    print('====================================================\n')
    print(f'插件目录：{EXT_ROOT}')
    print(f'Python  ：{sys.executable}\n')

    # Allow passing extension ID via CLI arg as well
    cli_ids = [arg.strip() for arg in sys.argv[1:] if len(arg.strip()) == 32 and arg.strip().isalpha()]
    auto_ids = discover_extension_ids()
    ext_ids = sorted(set(cli_ids + auto_ids))

    if ext_ids:
        print(f'[OK] 已自动检测到浏览器中的插件 ID：{", ".join(ext_ids)}')
    else:
        print('[提示] 未自动扫描到插件 ID（请先在 Chrome 或 Edge 中加载本插件文件夹）。')
        print('请打开「本地收藏馆 -> 存储位置设置」复制 32 位插件 ID，粘贴到下方并回车：')
        manual = input('插件 ID: ').strip()
        if not manual:
            print('\n[取消] 未输入插件 ID，安装中止。')
            sys.exit(1)
        ext_ids = [manual]

    bat_path = write_launcher_bat()
    manifest_path = write_host_manifest(bat_path, ext_ids)
    register_hkcu(manifest_path)

    print('\n[成功] 本地直存桥接已注册完成！（已同时支持 Chrome 与 Edge）')
    print(f'  - 启动器  ：{bat_path}')
    print(f'  - 配置文件：{manifest_path}')
    print('\n接下来请：')
    print('  1. 回到 Chrome/Edge 扩展管理页，点击「AI 对话收藏馆」的 刷新(↻) 按钮；')
    print('  2. 打开「本地收藏馆 -> 更改存储位置」，即可永久直存任意 D 盘 / E 盘目录，重启浏览器永不弹窗！\n')


if __name__ == '__main__':
    main()
