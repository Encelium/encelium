// Internal preview. Sign nested helpers and frameworks before sealing the outer bundle.
const { signAsync } = require("@electron/osx-sign");

exports.sign = async function signPreview(options) {
  await signAsync({
    ...options,
    identity: "-",
    identityValidation: false,
    preAutoEntitlements: false,
    preEmbedProvisioningProfile: false,
    optionsForFile(file) {
      return { ...options.optionsForFile?.(file), timestamp: "none" };
    },
  });
};
