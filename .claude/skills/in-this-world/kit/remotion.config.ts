import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setEntryPoint('src/index.ts');
// WebGL on the GPU (ANGLE). Without a GPU (cloud Linux) use --gl swangle on the scripts.
Config.setChromiumOpenGlRenderer('angle');
