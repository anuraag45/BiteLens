const { withMainActivity, withAndroidManifest } = require('@expo/config-plugins');
module.exports = (config) => {
  withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0];
    const aliases = (app['activity-alias'] ??= []);
    if (!aliases.some((x) => x.$['android:name'] === '.ViewPermissionUsageActivity'))
      aliases.push({
        $: {
          'android:name': '.ViewPermissionUsageActivity',
          'android:exported': 'true',
          'android:targetActivity': '.MainActivity',
          'android:permission': 'android.permission.START_VIEW_PERMISSION_USAGE',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.VIEW_PERMISSION_USAGE' } }],
            category: [{ $: { 'android:name': 'android.intent.category.HEALTH_PERMISSIONS' } }],
          },
        ],
      });
    return c;
  });
  return withMainActivity(config, (c) => {
    const call =
      'dev.matinzd.healthconnect.permissions.HealthConnectPermissionDelegate.setPermissionDelegate(this)';
    const source = c.modResults.contents;
    if (!source.includes(call)) {
      c.modResults.contents = source.replace(/super\.onCreate\([^)]*\)/, (s) => s + '\n    ' + call);
      if (!c.modResults.contents.includes(call)) throw Error('MainActivity missing onCreate');
    }
    return c;
  });
};
