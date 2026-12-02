Pod::Spec.new do |s|
  s.name           = 'AvenasEmojiKeyboard'
  s.version        = '1.0.0'
  s.summary        = "The phone's own emoji keyboard, to pick one emoji"
  s.description    = "Opens iOS's emoji keyboard on an invisible field and hands back the first emoji tapped: a held chat message's + for any reaction."
  s.author         = 'Avenas'
  s.homepage       = 'https://avenas.app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.license        = { :type => 'MIT' }

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,swift}'
end
