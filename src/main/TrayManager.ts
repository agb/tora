/**
 * TrayManager - System Tray Management
 * Handles system tray icon, context menu, and status updates
 */

import { app, Tray, Menu, nativeImage, NativeImage } from 'electron';
import * as path from 'path';

export type TrayStatus = 'idle' | 'active' | 'processing' | 'error';

export interface TrayManagerOptions {
  onShowWindow: () => void;
  onHideWindow: () => void;
  onOpenSettings: () => void;
  onToggleMonitoring: (enabled: boolean) => void;
  onQuit: () => void;
}

export class TrayManager {
  private tray: Tray | null = null;
  private status: TrayStatus = 'idle';
  private isMonitoring: boolean = true;
  private options: TrayManagerOptions;

  constructor(options: TrayManagerOptions) {
    this.options = options;
    this.createTray();
  }

  /**
   * Create system tray icon
   */
  private createTray(): void {
    // Create tray icon (use a simple icon, you can replace with actual icon file)
    const iconPath = this.getIconPath();
    const icon = this.createIcon(iconPath);
    
    this.tray = new Tray(icon);
    this.tray.setToolTip('ToraText - Clipboard Translation');
    
    this.updateContextMenu();

    // Double-click to show window
    this.tray.on('double-click', () => {
      this.options.onShowWindow();
    });
  }

  /**
   * Get icon path based on platform
   */
  private getIconPath(): string {
    return path.join(app.getAppPath(), 'assets', 'icon.svg');
  }

  /**
   * Create icon with fallback
   */
  private createIcon(iconPath: string): NativeImage {
    try {
      const icon = nativeImage.createFromPath(iconPath);
      if (icon.isEmpty()) {
        return this.createDefaultIcon();
      }
      return icon.resize({ width: 16, height: 16 });
    } catch {
      return this.createDefaultIcon();
    }
  }

  /**
   * Create a default icon if no icon file exists
   */
  private createDefaultIcon(): NativeImage {
    // Keep the tray mark monochrome so every app surface uses one visual system.
    const size = 16;
    const markColor = this.status === 'idle' ? '#777' : '#fff';
    
    // Create a data URL for a simple colored icon
    const canvas = `
      <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${size}" height="${size}" fill="#000"/>
        <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="${markColor}" font-size="10" font-family="Arial">T</text>
      </svg>
    `;
    
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(canvas).toString('base64')}`;
    return nativeImage.createFromDataURL(dataUrl);
  }

  /**
   * Update context menu
   */
  private updateContextMenu(): void {
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'ToraText',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: this.isMonitoring ? '✓ Monitoring Active' : '○ Monitoring Disabled',
        click: () => {
          this.isMonitoring = !this.isMonitoring;
          this.options.onToggleMonitoring(this.isMonitoring);
          this.updateStatus(this.isMonitoring ? 'active' : 'idle');
          this.updateContextMenu();
        },
      },
      { type: 'separator' },
      {
        label: 'Show Window',
        click: () => this.options.onShowWindow(),
      },
      {
        label: 'Hide Window',
        click: () => this.options.onHideWindow(),
      },
      { type: 'separator' },
      {
        label: 'Settings',
        click: () => this.options.onOpenSettings(),
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => this.options.onQuit(),
      },
    ]);

    this.tray?.setContextMenu(contextMenu);
  }

  /**
   * Update tray status and icon
   */
  public updateStatus(status: TrayStatus): void {
    this.status = status;
    
    // Update icon color based on status
    const icon = this.createDefaultIcon();
    this.tray?.setImage(icon);

    // Update tooltip
    const statusText = {
      idle: 'Idle',
      active: 'Active',
      processing: 'Processing...',
      error: 'Error',
    }[status];
    
    this.tray?.setToolTip(`ToraText - ${statusText}`);
  }

  /**
   * Set monitoring state
   */
  public setMonitoring(enabled: boolean): void {
    this.isMonitoring = enabled;
    this.updateContextMenu();
    this.updateStatus(enabled ? 'active' : 'idle');
  }

  /**
   * Get current monitoring state
   */
  public isMonitoringEnabled(): boolean {
    return this.isMonitoring;
  }

  /**
   * Show balloon notification (Windows only)
   */
  public showBalloon(title: string, content: string): void {
    if (process.platform === 'win32') {
      this.tray?.displayBalloon({
        title,
        content,
        iconType: 'info',
      });
    }
  }

  /**
   * Destroy tray
   */
  public destroy(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}
