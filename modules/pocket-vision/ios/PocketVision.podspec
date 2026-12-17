Pod::Spec.new do |s|
  s.name           = 'PocketVision'
  s.version        = '1.0.0'
  s.summary        = 'On-device text and barcode reading for Pocket Home'
  s.description    = 'Reads text and product barcodes from photos with Apple Vision. Nothing leaves the device.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'ImageIO', 'CoreGraphics'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
