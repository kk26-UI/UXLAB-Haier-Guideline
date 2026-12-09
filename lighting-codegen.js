/* Portable C99 baseline headers for the normative PPT motion rules. */
const LIGHTING_CODEGEN = (() => {
  const kinds = { breath:0, flow:1, outward:2, inward:3, pulse:4, flash:5, double_flash:6, scan:7, fill:8, pendulum:9, voice:10, power_on:11, power_off:12, radial_on:13 };
  function header(scene) {
    const m = scene.standardMotion, symbol = `blink_${scene.id}`, macro = symbol.toUpperCase();
    const pixelCount = scene.display === 'dot' ? 1 : scene.display === 'line' ? 8 : 2500;
    const hex = LIGHTING_COLORS[scene.color === 'BRAND' ? 'ICE_BLUE' : scene.color] || LIGHTING_AI_STOPS[0];
    const rgb = value => [1,3,5].map(i => parseInt(value.slice(i,i+2),16));
    const stops = LIGHTING_SCENE_PALETTE(scene), base = scene.color === 'AI_GRADIENT' ? stops[0] : rgb(hex);
    const number = value => Number(value).toFixed(8) + 'f';
    const note = value => String(value).replace(/\*\//g,'* /').replace(/[\r\n]+/g,' ');
    if (!(m.kind in kinds)) throw new Error(`Unsupported standard motion: ${m.kind}`);
    return `/*
 * BLINK / Haier lighting baseline - ${note(scene.name)}
 * Source: Blink lighting interaction standard PPT, slide ${scene.motionSourceSlide}.
 * Motion rule: ${note(scene.motionRule)}
 * Standard RGB base: (${base.join(', ')}).
 * AI RGB stops: ${stops.map(v => '('+v.join(', ')+')').join(' -> ')}.
 *
 * C99, no allocation, no platform SDK. Link the math library if required (-lm).
 * Call ${symbol}_sample(elapsed_ms, led_index, audio_level) per LED,
 * or ${symbol}_render(elapsed_ms, output, capacity, audio_level).
 * Restart elapsed_ms at zero when entering this scene. Power on/off are one-shot.
 * audio_level: normalized speech volume/intonation envelope in [0,1].
 * Map RGB output to the hardware's RGB/GRB order and PWM/DMA driver externally.
 * Override the macros BEFORE including this header to adapt LED count/layout.
 * Matrix LEDs are logical row-major; remap serpentine wiring in the driver.
 * Adapt flashing/programming to the LED hardware, preserving the rule and RGB.
 * RGB references must be calibrated against physical standard samples.
 */
#ifndef ${macro}_H
#define ${macro}_H
#include <stdint.h>
#include <stddef.h>
#include <math.h>

#ifndef ${macro}_LED_COUNT
#define ${macro}_LED_COUNT ${pixelCount}u
#endif
#ifndef ${macro}_MATRIX_WIDTH
#define ${macro}_MATRIX_WIDTH ${scene.display === 'matrix' ? 50 : pixelCount}u
#endif
#ifndef ${macro}_PERIOD_MS
#define ${macro}_PERIOD_MS ${m.period}u
#endif
#if ${macro}_LED_COUNT < 1 || ${macro}_LED_COUNT > 65535
#error "LED_COUNT must be between 1 and 65535"
#endif
#if ${macro}_MATRIX_WIDTH < 1 || ${macro}_MATRIX_WIDTH > ${macro}_LED_COUNT
#error "MATRIX_WIDTH must be between 1 and LED_COUNT"
#endif
#if ${macro}_PERIOD_MS < 1
#error "PERIOD_MS must be positive"
#endif
${m.periodMin ? `#if ${macro}_PERIOD_MS < ${m.periodMin} || ${macro}_PERIOD_MS > ${m.periodMax}
#error "PERIOD_MS must satisfy the PPT range ${m.periodMin}-${m.periodMax}ms"
#endif
` : ''}
typedef struct { uint8_t r, g, b; } ${symbol}_rgb_t;
static inline float ${symbol}_clamp(float v) {
    if (!(v >= 0.0f)) return 0.0f; /* Also handles NaN. */
    return v > 1.0f ? 1.0f : v;
}
static inline uint8_t ${symbol}_channel(float v) {
    return (uint8_t)floorf(${symbol}_clamp(v / 255.0f) * 255.0f + 0.5f);
}
static inline ${symbol}_rgb_t ${symbol}_sample(uint32_t elapsed_ms,
        uint16_t led_index, float audio_level) {
    const float tau = 6.2831853071795864769f;
    const float minimum = ${number(m.kind === 'pulse' ? 0 : m.min)};
    const float maximum = ${number(m.max)};
    const uint32_t period = ${macro}_PERIOD_MS;
    const uint32_t count = ${macro}_LED_COUNT;
    const uint32_t columns = ${scene.display === 'matrix' ? `${macro}_MATRIX_WIDTH` : 'count'};
    const uint32_t col = (uint32_t)led_index % columns;
    const float x = columns > 1u ? (float)col / (float)(columns - 1u) : 0.5f;
    const float distance = fabsf(2.0f * x - 1.0f);
    const float cycle = (float)(elapsed_ms % period) / (float)period;
    float brightness = minimum;
    ${symbol}_rgb_t result = { 0u, 0u, 0u };
    static const uint8_t base[3] = { ${base.join('u, ')}u };
    static const uint8_t stops[5][3] = {
        ${stops.map(v => '{ '+v.join('u, ')+'u }').join(',\n        ')}
    };
    float color[3] = { (float)base[0], (float)base[1], (float)base[2] };
    if ((uint32_t)led_index >= count) return result;
    (void)stops;
    switch (${kinds[m.kind]}) {
    case 0: /* sine breathing */
        brightness = minimum + (maximum-minimum) * (0.5f-0.5f*cosf(tau*cycle));
        break;
    case 1: /* left-to-right, wavelength = half the strip */
        brightness = minimum + (maximum-minimum) * (0.5f+0.5f*cosf(tau*(cycle-2.0f*x)));
        break;
    case 2: /* center to edges */
    case 3: /* edges to center */ {
        const float sign = ${kinds[m.kind]} == 2 ? -1.0f : 1.0f;
        brightness = minimum + (maximum-minimum) * (0.5f+0.5f*cosf(tau*(cycle+sign*distance)));
        break;
    }
    case 4: /* 600ms rise, 600ms hold, snap off */ {
        const uint32_t q = elapsed_ms % period;
        const float rise = ${number(m.rise || 600)};
        brightness = q < (uint32_t)rise ? maximum * ((float)q/rise) : maximum;
        break;
    }
    case 5: /* low segment first, then full-bright segment */
        brightness = elapsed_ms % period < ${m.off || 400}u ? minimum : maximum;
        break;
    case 6: /* double flash with a 1200ms pause */ {
        const uint32_t q = elapsed_ms % period;
        brightness = q < ${m.on || 100}u || (q >= ${(m.on || 100)+(m.gap || 100)}u && q < ${(m.on || 100)*2+(m.gap || 100)}u) ? maximum : minimum;
        break;
    }
    case 7: /* a full-bright scan point over 20% baseline */
        brightness = (elapsed_ms / ${m.step || 120}u) % columns == col ? maximum : minimum;
        break;
    case 8: /* fill left-to-right, then hold full briefly */
        brightness = ${symbol}_clamp(cycle / 0.9f * (float)columns - (float)col);
        break;
    case 9: /* pendulum moving at uniform speed */ {
        const float pos = cycle < 0.5f ? 2.0f*cycle : 2.0f*(1.0f-cycle);
        const float width = ${scene.display === 'matrix' ? '0.22448980f' : '0.57142857f'};
        const float d = fabsf(x-pos);
        brightness = minimum + (maximum-minimum) * ${symbol}_clamp(1.0f-d/width);
        break;
    }
    case 10: /* contraction/expansion amplitude follows the speech envelope */ {
        const float envelope = ${symbol}_clamp(audio_level);
        const float extent = envelope * (0.15f+0.85f*(0.5f+0.5f*sinf(tau*cycle)));
        brightness = extent > 0.0f && distance <= extent ? maximum*(1.0f-0.3f*distance/extent) : minimum;
        break;
    }
    case 11: /* one-shot power on */
    case 12: /* one-shot power off */
    case 13: /* radial power-on adaptation */ {
        float d = distance;
        float progress = ${symbol}_clamp((float)elapsed_ms/(float)period);
        if (${kinds[m.kind]} == 13) {
            const uint32_t rows = (count+columns-1u)/columns;
            const float y = rows > 1u ? (float)((uint32_t)led_index/columns)/(float)(rows-1u) : 0.5f;
            d = sqrtf((x-0.5f)*(x-0.5f)+(y-0.5f)*(y-0.5f))*1.41421356f;
        }
        if (${scene.display === 'dot' ? '1' : '0'}) d = 0.0f;
        if (${kinds[m.kind]} == 12) d = 1.0f-d;
        if (${scene.display === 'dot' ? '0' : '1'}) progress = ${symbol}_clamp((progress-0.65f*d)/0.35f);
        brightness = 0.5f-0.5f*cosf(3.14159265358979323846f*progress);
        if (${kinds[m.kind]} == 12) brightness = 1.0f-brightness;
        if (elapsed_ms >= period) brightness = ${kinds[m.kind] === 12 ? '0.0f' : '1.0f'};
        break;
    }
    default: break;
    }
    (void)audio_level;
    if (${m.gradient ? 1 : 0}) {
        const float phase = (float)(elapsed_ms % ${m.gradientPeriod || 2500}u) / ${number(m.gradientPeriod || 2500)} * 5.0f + 5.0f*x;
        const float wrapped = fmodf(phase,5.0f);
        const uint32_t from = (uint32_t)floorf(wrapped), to = (from+1u)%5u;
        const float mix = wrapped-(float)from;
        uint32_t channel;
        for (channel=0u; channel<3u; ++channel)
            color[channel] = (float)stops[from][channel] + ((float)stops[to][channel]-(float)stops[from][channel])*mix;
    }
    result.r = ${symbol}_channel(color[0]*brightness);
    result.g = ${symbol}_channel(color[1]*brightness);
    result.b = ${symbol}_channel(color[2]*brightness);
    return result;
}
static inline void ${symbol}_render(uint32_t elapsed_ms, ${symbol}_rgb_t *output,
        size_t capacity, float audio_level) {
    size_t i, length = capacity < ${macro}_LED_COUNT ? capacity : ${macro}_LED_COUNT;
    if (!output) return;
    for (i=0u; i<length; ++i) output[i] = ${symbol}_sample(elapsed_ms,(uint16_t)i,audio_level);
}
#endif /* ${macro}_H */
`;
  }
  return { header };
})();
