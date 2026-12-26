import type { NextConfig } from "next";
import { CITY_PATH } from "./src/lib/city-path";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  basePath: CITY_PATH,
};

export default config;
