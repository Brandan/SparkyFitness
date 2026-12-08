import { ConfigPlugin, withEntitlementsPlist } from 'expo/config-plugins';

/**
 * Drops `com.apple.developer.default-data-protection` from the app's
 * entitlements. Expo SDK 58's prebuild adds it, and it is an App ID capability
 * ("Data Protection") that has to be enabled on the registered bundle
 * identifier. Xcode Cloud's automatic signing cannot enable it, so the archive
 * export fails with:
 *
 *   Automatic signing cannot update your registered bundle identifier to
 *   enable Data Protection.
 *
 * Nothing is lost by dropping it: files the app writes without an explicit
 * protection class already get `CompleteUntilFirstUserAuthentication`, the
 * value the entitlement set.
 *
 * Register it first in app.config.ts's `plugins` array, so its delete runs
 * after every plugin that adds entitlements (see the note on `devPlugins`).
 */
const withoutDataProtectionEntitlement: ConfigPlugin = (config) =>
  withEntitlementsPlist(config, (innerConfig) => {
    delete innerConfig.modResults[
      'com.apple.developer.default-data-protection'
    ];
    return innerConfig;
  });

export default withoutDataProtectionEntitlement;
