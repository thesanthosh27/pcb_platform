-- ==============================================================================
-- Migration: Component Categorization & Multi-Package Variants
-- File: supabase/migrations/20261221_categories_and_packages.sql
-- Description:
--   1. Adds `category` column (default 'Other') to public.components
--      while leaving all existing columns untouched for full backward compatibility.
--   2. Creates `public.component_packages` table for storing multiple package
--      variants (e.g., DIP-24, SOIC-24, SSOP-24, VSOP-24) under one component ID.
--   3. Disables RLS and grants full access on public.component_packages and its
--      sequence to anon, authenticated, and service_role.
--   4. Auto-categorizes already-uploaded components using case-insensitive
--      keyword matching on name, tags, and description.
-- ==============================================================================

-- 1. Add category column to public.components
ALTER TABLE public.components
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Other';

CREATE INDEX IF NOT EXISTS idx_components_category
  ON public.components (category);

-- 2. Create public.component_packages table
CREATE TABLE IF NOT EXISTS public.component_packages (
  id BIGSERIAL PRIMARY KEY,
  component_id BIGINT NOT NULL REFERENCES public.components(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL,
  symbol_preview_url TEXT,
  footprint_preview_url TEXT,
  symbol_file_url TEXT,
  footprint_file_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_component_packages_component_id
  ON public.component_packages (component_id);

-- 3. Disable RLS & Grant Permissions (matching existing Supabase setup)
ALTER TABLE public.component_packages DISABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.component_packages TO anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.component_packages_id_seq TO anon, authenticated, service_role;

-- 4. Smart Auto-Categorization for Existing Components
--    Matches case-insensitively across name, tags, and description.
--    Only updates rows currently set to NULL or 'Other' so manual categories are preserved.
UPDATE public.components
SET category = CASE
  -- Microcontrollers (checked before Connectors & Modules so ESP32/Arduino dev boards classify here)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(microcontroller|\ymcu\y|\yesp32\y|\yesp8266\y|arduino|atmega|attiny|stm32|rp2040|\ypic1[0-9]|\ypic2[0-9]|\ypic3[0-9]|msp430|teensy|nodemcu|nano\s*v3|uno\s*r3|mega\s*2560|cortex-m|samd21|ch32|nrf52|pico\y)'
    THEN 'Microcontrollers'

  -- Displays (checked before Connectors & Modules so OLED/TFT modules classify here)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ydisplay\y|\yoled\y|\ytft\y|\ylcd\y|ssd1306|ssd1309|sh1106|st7735|st7789|ili9341|ili9488|hd44780|7[- ]?segment|seven[- ]?segment|epaper|e-ink|max7219|tm1637|nok[i]?a\s*5110|matrix\s*display)'
    THEN 'Displays'

  -- Sensors (checked before ICs / Modules so sensor ICs & breakout boards classify here)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ysensor\y|mics[- ]?\d+|dht11|dht22|bme280|bme680|bmp180|bmp280|ds18b20|lm35|tmp36|mpu6050|mpu9250|adxl345|hc[- ]?sr04|vl53l|mq[- ]?\d+|bh1750|acs712|ina219|ina226|hx711|\yldr\y|thermistor|photodiode|phototransistor|\ypir\y|ultrasonic|accelerometer|gyroscope|magnetometer|barometer|humidity|gas\s*sensor|temp(erature)?\s*sensor|hall\s*effect)'
    THEN 'Sensors'

  -- Integrated Circuits (ICs)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(integrated\s+circuit|\yics?\y|74hc|74ls|74hct|cd40|cd74hc|ne555|lm555|lm358|lm324|lm393|lm311|lm386|tl072|tl082|ne5532|op[- ]?amp|multiplexer|demultiplexer|\ymux\y|shift\s*register|decoder|encoder|comparator|flip[- ]?flop|timer\s*ic|voltage\s*regulator|ams1117|lm7805|lm78\d{2}|lm79\d{2}|lm317|lm2596|xl4015|tps\d{4,5}|mcp\d{3,4}|ads\d{3,4}|pcf\d{4}|max\d{3,4}|ft232|ch340|cp210|l293d?|l298n?|uln2003|uln2803|drv8825|a4988|tmc220\d|pca9685|ds1307|ds3231|at24c|\yldo\y|\ybuck\y|\yboost\y|motor\s*driver|\ydac\y|\yadc\y|eeprom|transceiver|opto[- ]?coupler|pc817|4n35|\ytimer\y)'
    THEN 'Integrated Circuits (ICs)'

  -- Transistors
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(transistor|mosfet|\ybjt\y|\yigbt\y|\yjfet\y|2n2222|pn2222|2n3904|2n3906|2n7000|2n7002|bc547|bc548|bc557|bc337|bd139|bd140|tip120|tip122|tip31|tip32|tip41|tip42|irfz?\d+|irlz?\d+|ao3400|ao3401|s8050|s8550|2sc\d+|2sa\d+|\ynpn\y|\ypnp\y|darlington|triac|\yscr\y)'
    THEN 'Transistors'

  -- Diodes
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ydiode\y|1n400[1-7]|1n4148|1n5819|1n5822|1n5408|ss14|ss24|ss34|ss54|bat54|bav99|schottky|zener|rectifier|\ytvs\y|varactor|bridge\s*rectifier|\yleds?\y|ws2812|neopixel)'
    THEN 'Diodes'

  -- Resistors
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\yresistor\y|potentiometer|trimpot|trimmer\s*pot|varistor|\yntc\y|\yptc\y|\yshunt\y|rheostat|pull[- ]?up|pull[- ]?down|\yohm\y|\y0[2468]0[2356]\s*r\y)'
    THEN 'Resistors'

  -- Capacitors
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ycapacitor\y|electrolytic|ceramic\s*cap|tantalum|supercap|\ymlcc\y|film\s*cap|decoupling\s*cap)'
    THEN 'Capacitors'

  -- Connectors & Modules
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(connector|pin\s*header|header\s*pin|male\s*header|female\s*header|\yheader\y|usb[- ]?[abc]|micro[- ]?usb|type[- ]?c|\yjst\y|molex|dupont|rj45|rj11|hdmi|barrel\s*jack|dc\s*jack|audio\s*jack|terminal\s*block|screw\s*terminal|relay|push\s*button|tactile\s*switch|toggle\s*switch|slide\s*switch|dip\s*switch|\yswitch\y|\ybutton\y|buzzer|speaker|battery\s*holder|sd\s*card|microsd|antenna|crystal|oscillator|module|breakout|nrf24l01|hc[- ]?05|hc[- ]?06|sim800|neo[- ]?6m|lora|sx1278|socket|jumper|fuse|inductor|ferrite)'
    THEN 'Connectors & Modules'

  ELSE 'Other'
END
WHERE category IS NULL OR category = 'Other';

-- 5. Refresh PostgREST schema cache so the new column & table are immediately visible
NOTIFY pgrst, 'reload schema';
