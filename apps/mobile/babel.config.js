/* global module */
module.exports = function (api) {
  api.cache(true);
  return {
    // The reanimated plugin is listed explicitly (and must stay last), so the preset's auto-add is disabled.
    presets: [["babel-preset-expo", { reanimated: false }]],
    plugins: ["react-native-reanimated/plugin"],
  };
};
