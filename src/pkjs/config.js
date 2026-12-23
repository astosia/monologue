module.exports = [
  {
    "type": "heading",
    "defaultValue": "monologue"
  },
  {
    "type": "text",
    "defaultValue": "<p>by astosia</p>"
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Features"
      },
      {
        "type": "toggle",
        "label": "Watchface Style",
        "messageKey": "ForegroundShape",
        "description": "Off = Rectangular, On = Round",
        "capabilities": [
          "RECT"
        ],
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Digital Time Style",
        "messageKey": "DigitalHour",
        "description": "Off = Digital Minute, Hour Hand, On = Digital Hour, Minute Hand",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Add leading zero to 12h time",
        "messageKey": "AddZero12h",
        "defaultValue": false
      },
      {
        "type": "toggle",
        "label": "Remove leading zero from 24h time",
        "messageKey": "RemoveZero24h",
        "defaultValue": false
      },
      {
        "type": "toggle",
        "label": "Date visible",
        "messageKey": "EnableDate",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Logo visible",
        "messageKey": "EnableLogo",
        "defaultValue": true
      },
      {
         "type": "input",
         "messageKey": "LogoText",
         "defaultValue": "monologue",
         "label": "Custom Logo Text",
         "attributes": {
           "placeholder": "monologue"
         }
      },
      {
        "type": "toggle",
        "label": "Battery Value visible",
        "messageKey": "EnableBattery",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Battery Line visible",
        "messageKey": "EnableBatteryLine",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Show Major Tickmarks",
        "messageKey": "showMajorTick",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "label": "Show Minor Tickmarks",
        "messageKey": "showMinorTick",
        "defaultValue": true
      },
      {
        "type": "toggle",
        "messageKey": "VibeOn",
        "label": "Vibrate on Bluetooth disconnect during Quiet Time",
        "description": "If set to off, will still vibrate on disconnect, but not during quiet time",
        "defaultValue": false
<<<<<<< HEAD
      },
      {
        "type": "toggle",
        "messageKey": "VibeOn",
        "label": "Vibrate on Bluetooth disconnect during Quiet Time",
        "description": "If set to off, will still vibrate on disconnect, but not during quiet time",
        "defaultValue": false
=======
>>>>>>> bb627a6 (tidy up before updates)
      }
    ]
  },
   {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Layout"
      },
        {
        "type": "select",
        "messageKey": "PosTop",
        "label": "Top Position",
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
            "defaultValue": "lo",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosRight",
        "label": "Right Position",
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
<<<<<<< HEAD
=======
        "defaultValue": "ap",
>>>>>>> bb627a6 (tidy up before updates)
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosBottom",
        "label": "Bottom Position",
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
        "defaultValue": "dt",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosLeft",
        "label": "Left Position",
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
        "defaultValue": "hr",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosTop",
        "label": "Top Position",
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
        "defaultValue": "lo",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosRight",
        "label": "Right Position",
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
<<<<<<< HEAD
        "defaultValue": "em",
=======
        "defaultValue": "ap",
>>>>>>> bb627a6 (tidy up before updates)
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosBottom",
        "label": "Bottom Position",
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
        "defaultValue": "dt",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        },
        {
        "type": "select",
        "messageKey": "PosLeft",
        "label": "Left Position",
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
        "defaultValue": "hr",
            "options": [
          {
            "label": "Empty",
            "value": "em"
          },
          {
            "label": "Time Digits",
            "value": "hr"
          },
          {
            "label": "AM/PM marker",
            "value": "ap"
          },
          {
            "label": "Date",
            "value": "dt"
          },
          {
            "label": "Battery & Logo",
            "value": "lo"
          }
        ]
        }
    ]
  },
  {
    "type": "submit",
    "defaultValue": "Save"
  },
  {
    "type": "section",
    "capabilities": [ "COLOR" ],
    "items": [
      {
        "type": "heading",
        "defaultValue": "Colours"
      },
      {
        "type": "toggle",
       "label": "Minute Hand Shadow On",
       "messageKey": "ShadowOn",
       "defaultValue": true
      },
      {
        "type": "radiogroup",
        "messageKey": "ThemeSelect",
        "defaultValue": "wh",
        "label": "COLOUR THEME SELECT",
        "options": [
          {
            "label": "White Background",
            "value": "wh"
          },
          {
            "label": "Black Background",
            "value": "bl"
          },
          {
              "label": "Blue Background",
              "value": "bu"
          },
          {
              "label": "Purple Background",
              "value": "pl"
          },
          {
              "label": "Black & Green",
              "value": "gr"
          },
          {
            "label": "Custom Colours",
            "value": "cu"
          }
        ]
      },
      {
           "type": "heading",
           "defaultValue": "Custom Colours"
      },
      {
        "type": "color",
        "label": "Background Colour",
        "messageKey": "BackgroundColor1",
        "defaultValue": "FFFFFF"
      },
      {
        "type": "color",
        "label": "Minute Hand Shadow Colour",
        "messageKey": "MinuteHandShadowColor",
<<<<<<< HEAD
        "defaultValue": "AAAAAA"
=======
        "defaultValue": "AAAAFF"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Major Tickmark Colour",
        "messageKey": "MajorTickColor",
<<<<<<< HEAD
        "defaultValue": "000000"
=======
        "defaultValue": "0055AA"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Minor Tickmark Colour",
        "messageKey": "MinorTickColor",
<<<<<<< HEAD
        "defaultValue": "000000"
=======
        "defaultValue": "AAAAFF"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Hours Digits Colour",
        "messageKey": "HourDigitsColor",
<<<<<<< HEAD
        "defaultValue": "FFFFFF"
=======
        "defaultValue": "0055AA"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Minute Hand Colour",
        "messageKey": "MinutesHandColor",
<<<<<<< HEAD
        "defaultValue": "FFFFFF"
=======
        "defaultValue": "0055AA"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Date, Battery & Logo Text Colour",
        "messageKey": "DateColor",
<<<<<<< HEAD
        "defaultValue": "000000"
=======
        "defaultValue": "555555"
>>>>>>> bb627a6 (tidy up before updates)
      },
      {
        "type": "color",
        "label": "Battery Line Colour",
        "messageKey": "BatteryLineColor",
        "defaultValue": "FF5500"
      },
      {
        "type": "color",
        "label": "Quiet Time and Bluetooth Icon Colour",
        "messageKey": "BTQTColor",
<<<<<<< HEAD
        "defaultValue": "000000"
=======
        "defaultValue": "555555"
>>>>>>> bb627a6 (tidy up before updates)
      }
    ]
  },
  {
    "type": "section",
    "capabilities": [ "BW" ],
    "items": [
      {
        "type": "heading",
        "defaultValue": "Colours"
      },
      {
        "type": "toggle",
       "label": "Minute Hand Shadow On",
       "messageKey": "BWShadowOn",
       "defaultValue": true
      },
       {
         "type": "radiogroup",
         "messageKey": "BWThemeSelect",
         "defaultValue": "wh",
         "label": "COLOUR THEME SELECT",
         "options": [
           {
             "label": "White Background",
             "value": "wh"
           },
           {
             "label": "Black Background",
             "value": "bl"
           },
           {
             "label": "Custom Colours",
             "value": "cu"
           }
         ]
       },
          {
            "type": "heading",
            "defaultValue": "Custom Colours"
          },
      {
        "type": "color",
        "label": "Background Colour",
        "messageKey": "BWBackgroundColor1",
        "defaultValue": "FFFFFF",
        "allowGray": true
      },
      {
        "type": "color",
        "label": "Minute Hand Shadow Colour",
        "messageKey": "BWMinuteHandShadowColor",
        "defaultValue": "AAAAAA",
        "allowGray": true
      },
      {
        "type": "color",
        "label": "Tickmark Colour",
        "messageKey": "BWMajorTickColor",
        "defaultValue": "000000"
      },
      {
        "type": "color",
        "label": "Minute Hand & Battery Line Colour",
        "messageKey": "BWMinHandBatLineColor",
        "defaultValue": "000000"
      },
      {
        "type": "color",
        "label": "Hours Digits Colour",
        "messageKey": "BWHourDigitsColor",
        "defaultValue": "000000"
      },
      {
        "type": "color",
        "label": "Date, Battery Value & Logo Text Colour",
        "messageKey": "BWDateColor",
        "defaultValue": "000000"
      },
      {
        "type": "color",
        "label": "Quiet Time and Bluetooth Icon Colour",
        "messageKey": "BWBTQTColor",
        "defaultValue": "000000"
      }
    ]
  },
  {
    "type": "submit",
    "defaultValue": "Save"
  },
  {
    "type": "section",
    "items": [
      {
        "type": "heading",
        "defaultValue": "Analogue Hand Style"
      },
      {
        "type": "slider",
        "label": "Minute Hand Thickness",
        "messageKey": "HandThickness",
        "description": "Default = 2",
        "defaultValue": 2,
        "min": 1,
        "max": 5,
        "step": 1
      },
      {
        "type": "slider",
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
        "label": "Hand Centre Radius",
        "messageKey": "CentreSize",
        "defaultValue": 7,
        "description": "Default = 7",
        "min": 1,
        "max": 11,
        "step": 1
      },
      {
        "type": "slider",
<<<<<<< HEAD
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
=======
        "capabilities": ["PLATFORM_EMERY"],
>>>>>>> bb627a6 (tidy up before updates)
        "label": "Hand Centre Radius",
        "messageKey": "CentreSize",
        "defaultValue": 9,
        "description": "Default = 9",
        "min": 1,
        "max": 15,
        "step": 1
      },
      {
        "type": "slider",
<<<<<<< HEAD
=======
        "capabilities": ["PLATFORM_GABBRO"],
        "label": "Hand Centre Radius",
        "messageKey": "CentreSize",
        "defaultValue": 11,
        "description": "Default = 11",
        "min": 1,
        "max": 15,
        "step": 1
      },
      {
        "type": "slider",
>>>>>>> bb627a6 (tidy up before updates)
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
        "label": "Hand Centre Inner Radius",
        "messageKey": "InnerCentreSize",
        "defaultValue": 1,
        "description": "Default = 1",
        "min": 0,
        "max": 9,
        "step": 1
      },
      {
        "type": "slider",
<<<<<<< HEAD
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
=======
        "capabilities": ["PLATFORM_EMERY"],
>>>>>>> bb627a6 (tidy up before updates)
        "label": "Hand Centre Inner Radius",
        "messageKey": "InnerCentreSize",
        "defaultValue": 2,
        "description": "Default = 2",
        "min": 0,
        "max": 9,
        "step": 1
      },
      {
        "type": "slider",
<<<<<<< HEAD
=======
        "capabilities": ["PLATFORM_GABBRO"],
        "label": "Hand Centre Inner Radius",
        "messageKey": "InnerCentreSize",
        "defaultValue": 3,
        "description": "Default = 3",
        "min": 0,
        "max": 9,
        "step": 1
      },
      {
        "type": "slider",
>>>>>>> bb627a6 (tidy up before updates)
        "label": "Hand End Radius",
        "messageKey": "BackSize",
        "defaultValue": 4,
        "description": "Default = 4",
        "min": 0,
        "max": 9,
        "step": 1
      },
      {
        "type": "slider",
        "label": "Hand End Length",
        "messageKey": "BackLen",
<<<<<<< HEAD
        "capabilities": ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"],
=======
        "capabilities": ["PLATFORM_EMERY"],
>>>>>>> bb627a6 (tidy up before updates)
        "defaultValue": 28,
        "description": "Default = 28",
        "min": 0,
        "max": 40,
        "step": 2
      },
      {
        "type": "slider",
        "label": "Hand End Length",
        "messageKey": "BackLen",
<<<<<<< HEAD
=======
        "capabilities": ["PLATFORM_GABBRO"],
        "defaultValue": 32,
        "description": "Default = 32",
        "min": 0,
        "max": 40,
        "step": 2
      },
      {
        "type": "slider",
        "label": "Hand End Length",
        "messageKey": "BackLen",
>>>>>>> bb627a6 (tidy up before updates)
        "capabilities": ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"],
        "defaultValue": 22,
        "description": "Default = 22",
        "min": 0,
        "max": 30,
        "step": 2
      }
    ]
  },
  {
    "type": "submit",
    "defaultValue": "Save"
  },
];